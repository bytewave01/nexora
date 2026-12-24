// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title NexoraLendingPool
 * @notice Minimal, self-contained, non-custodial Lending & Borrowing market for QMS Testnet.
 *         - Lenders supply ERC-20 liquidity (e.g., USDC) to earn pro-rata borrow interest.
 *         - Borrowers lock native QMS collateral to borrow ERC-20 liquidity up to 70% LTV.
 *         - Zero external imports required (ready for Remix IDE or Foundry deployment).
 */
interface IERC20Minimal {
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function decimals() external view returns (uint8);
}

contract NexoraLendingPool {
    IERC20Minimal public immutable borrowToken;
    uint256 public immutable maxLtvBps = 7000;          // 70% max Loan-to-Value
    uint256 public immutable liquidationLtvBps = 8200;  // 82% liquidation threshold
    uint256 public immutable annualBorrowRateBps = 800; // 8.00% fixed APR on borrows

    // Reference price: how many borrowToken base units equal 1 QMS (1e18 wei).
    // e.g., for USDC (6 decimals) at 1 QMS = $0.50 => 500_000 (0.50 * 1e6).
    uint256 public qmsPriceInTokenUnits;
    address public owner;

    uint256 public totalSupplied;
    uint256 public totalBorrowed;
    uint256 public totalInterestAccrued;

    mapping(address => uint256) public suppliedBalance;
    mapping(address => uint256) public collateralQms;
    mapping(address => uint256) public borrowedPrincipal;
    mapping(address => uint256) public borrowStartTime;

    uint256 private _locked;

    event Supplied(address indexed lender, uint256 amount);
    event Withdrawn(address indexed lender, uint256 amount);
    event CollateralDeposited(address indexed borrower, uint256 qmsAmount);
    event CollateralWithdrawn(address indexed borrower, uint256 qmsAmount);
    event Borrowed(address indexed borrower, uint256 amount);
    event Repaid(address indexed borrower, uint256 principal, uint256 interest);
    event PriceUpdated(uint256 newPrice);

    error Reentrancy();
    error NotOwner();
    error ZeroAmount();
    error InsufficientLiquidity();
    error InsufficientBalance();
    error HealthFactorTooLow();
    error TransferFailed();

    modifier nonReentrant() {
        if (_locked == 1) revert Reentrancy();
        _locked = 1;
        _;
        _locked = 0;
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    /// @param _borrowToken Verified ERC-20 address (e.g., QMS Testnet USDC 0xDd4D...bf11)
    /// @param _initialQmsPrice Price of 1 QMS in borrowToken smallest units (e.g. 500000 = 0.50 USDC)
    constructor(address _borrowToken, uint256 _initialQmsPrice) {
        require(_borrowToken != address(0), "Invalid token");
        require(_initialQmsPrice > 0, "Invalid price");
        borrowToken = IERC20Minimal(_borrowToken);
        qmsPriceInTokenUnits = _initialQmsPrice;
        owner = msg.sender;
    }

    function setQmsPrice(uint256 _newPrice) external onlyOwner {
        require(_newPrice > 0, "Invalid price");
        qmsPriceInTokenUnits = _newPrice;
        emit PriceUpdated(_newPrice);
    }

    // ---- Lending (Supply / Withdraw ERC-20) ----

    function supplyLiquidity(uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        if (!borrowToken.transferFrom(msg.sender, address(this), amount)) revert TransferFailed();
        suppliedBalance[msg.sender] += amount;
        totalSupplied += amount;
        emit Supplied(msg.sender, amount);
    }

    function withdrawLiquidity(uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        if (suppliedBalance[msg.sender] < amount) revert InsufficientBalance();
        uint256 available = borrowToken.balanceOf(address(this));
        if (available < amount) revert InsufficientLiquidity();

        suppliedBalance[msg.sender] -= amount;
        totalSupplied -= amount;
        if (!borrowToken.transfer(msg.sender, amount)) revert TransferFailed();
        emit Withdrawn(msg.sender, amount);
    }

    // ---- Borrowing (QMS Collateral + ERC-20 Debt) ----

    function depositCollateral() external payable nonReentrant {
        if (msg.value == 0) revert ZeroAmount();
        collateralQms[msg.sender] += msg.value;
        emit CollateralDeposited(msg.sender, msg.value);
    }

    function withdrawCollateral(uint256 qmsAmount) external nonReentrant {
        if (qmsAmount == 0) revert ZeroAmount();
        if (collateralQms[msg.sender] < qmsAmount) revert InsufficientBalance();

        uint256 remainingCol = collateralQms[msg.sender] - qmsAmount;
        uint256 debt = getTotalDebt(msg.sender);
        if (debt > 0) {
            uint256 maxBorrowAfter = (remainingCol * qmsPriceInTokenUnits * maxLtvBps) / (1e18 * 10000);
            if (debt > maxBorrowAfter) revert HealthFactorTooLow();
        }

        collateralQms[msg.sender] = remainingCol;
        (bool ok, ) = payable(msg.sender).call{value: qmsAmount}("");
        if (!ok) revert TransferFailed();
        emit CollateralWithdrawn(msg.sender, qmsAmount);
    }

    function borrow(uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        uint256 available = borrowToken.balanceOf(address(this));
        if (available < amount) revert InsufficientLiquidity();

        uint256 interest = accruedInterest(msg.sender);
        uint256 newPrincipal = borrowedPrincipal[msg.sender] + interest + amount;
        uint256 maxBorrow = (collateralQms[msg.sender] * qmsPriceInTokenUnits * maxLtvBps) / (1e18 * 10000);
        if (newPrincipal > maxBorrow) revert HealthFactorTooLow();

        borrowedPrincipal[msg.sender] = newPrincipal;
        borrowStartTime[msg.sender] = block.timestamp;
        totalBorrowed += amount;
        totalInterestAccrued += interest;

        if (!borrowToken.transfer(msg.sender, amount)) revert TransferFailed();
        emit Borrowed(msg.sender, amount);
    }

    function repay(uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        uint256 interest = accruedInterest(msg.sender);
        uint256 principal = borrowedPrincipal[msg.sender];
        uint256 totalDebt = principal + interest;
        if (totalDebt == 0) revert ZeroAmount();

        uint256 payAmount = amount > totalDebt ? totalDebt : amount;
        if (!borrowToken.transferFrom(msg.sender, address(this), payAmount)) revert TransferFailed();

        uint256 interestPaid = payAmount > interest ? interest : payAmount;
        uint256 principalPaid = payAmount - interestPaid;

        borrowedPrincipal[msg.sender] = totalDebt - payAmount;
        borrowStartTime[msg.sender] = borrowedPrincipal[msg.sender] > 0 ? block.timestamp : 0;
        totalBorrowed = totalBorrowed > principalPaid ? totalBorrowed - principalPaid : 0;
        totalInterestAccrued += interestPaid;

        emit Repaid(msg.sender, principalPaid, interestPaid);
    }

    // ---- View Helpers ----

    function accruedInterest(address user) public view returns (uint256) {
        uint256 principal = borrowedPrincipal[user];
        uint256 started = borrowStartTime[user];
        if (principal == 0 || started == 0 || block.timestamp <= started) return 0;
        uint256 elapsed = block.timestamp - started;
        return (principal * annualBorrowRateBps * elapsed) / (10000 * 365 days);
    }

    function getTotalDebt(address user) public view returns (uint256) {
        return borrowedPrincipal[user] + accruedInterest(user);
    }

    function getMaxBorrow(address user) public view returns (uint256) {
        return (collateralQms[user] * qmsPriceInTokenUnits * maxLtvBps) / (1e18 * 10000);
    }

    function getPosition(address user)
        external
        view
        returns (
            uint256 supplied,
            uint256 collateral,
            uint256 debt,
            uint256 maxBorrow,
            uint256 availableBorrow
        )
    {
        supplied = suppliedBalance[user];
        collateral = collateralQms[user];
        debt = getTotalDebt(user);
        maxBorrow = getMaxBorrow(user);
        availableBorrow = maxBorrow > debt ? maxBorrow - debt : 0;
    }

    function getProtocolStats()
        external
        view
        returns (
            uint256 _totalSupplied,
            uint256 _totalBorrowed,
            uint256 _availableLiquidity,
            uint256 _utilizationBps,
            uint256 _borrowAprBps,
            uint256 _qmsPrice
        )
    {
        _totalSupplied = totalSupplied;
        _totalBorrowed = totalBorrowed;
        _availableLiquidity = borrowToken.balanceOf(address(this));
        _utilizationBps = totalSupplied > 0 ? (totalBorrowed * 10000) / totalSupplied : 0;
        _borrowAprBps = annualBorrowRateBps;
        _qmsPrice = qmsPriceInTokenUnits;
    }
}
