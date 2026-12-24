// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title NexoraStakingVault
 * @notice Minimal, self-contained, non-custodial native QMS Staking Vault.
 *         Uses standard Synthetix reward-per-token accounting.
 *         Rewards only accrue from real funded QMS rewards (no fake APY).
 *         Zero external imports required (ready for Remix IDE or Foundry deployment).
 */
contract NexoraStakingVault {
    address public owner;

    uint256 public totalStaked;
    uint256 public rewardRatePerSecond; // QMS wei distributed across all stakers per second
    uint256 public lastUpdateTime;
    uint256 public rewardPerTokenStored;
    uint256 public periodFinish;

    mapping(address => uint256) public stakedBalance;
    mapping(address => uint256) public userRewardPerTokenPaid;
    mapping(address => uint256) public rewards;

    uint256 private _locked;

    event Staked(address indexed user, uint256 amount);
    event Unstaked(address indexed user, uint256 amount);
    event RewardClaimed(address indexed user, uint256 reward);
    event RewardFunded(uint256 reward, uint256 duration, uint256 ratePerSecond);

    error Reentrancy();
    error NotOwner();
    error ZeroAmount();
    error InsufficientStake();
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

    modifier updateReward(address account) {
        rewardPerTokenStored = rewardPerToken();
        lastUpdateTime = lastTimeRewardApplicable();
        if (account != address(0)) {
            rewards[account] = earned(account);
            userRewardPerTokenPaid[account] = rewardPerTokenStored;
        }
        _;
    }

    constructor() {
        owner = msg.sender;
    }

    function lastTimeRewardApplicable() public view returns (uint256) {
        return block.timestamp < periodFinish ? block.timestamp : periodFinish;
    }

    function rewardPerToken() public view returns (uint256) {
        if (totalStaked == 0) return rewardPerTokenStored;
        uint256 dt = lastTimeRewardApplicable() - lastUpdateTime;
        return rewardPerTokenStored + ((dt * rewardRatePerSecond * 1e18) / totalStaked);
    }

    function earned(address account) public view returns (uint256) {
        return
            ((stakedBalance[account] * (rewardPerToken() - userRewardPerTokenPaid[account])) / 1e18) +
            rewards[account];
    }

    function stake() external payable nonReentrant updateReward(msg.sender) {
        if (msg.value == 0) revert ZeroAmount();
        totalStaked += msg.value;
        stakedBalance[msg.sender] += msg.value;
        emit Staked(msg.sender, msg.value);
    }

    function unstake(uint256 amount) external nonReentrant updateReward(msg.sender) {
        if (amount == 0) revert ZeroAmount();
        if (stakedBalance[msg.sender] < amount) revert InsufficientStake();
        totalStaked -= amount;
        stakedBalance[msg.sender] -= amount;
        (bool ok, ) = payable(msg.sender).call{value: amount}("");
        if (!ok) revert TransferFailed();
        emit Unstaked(msg.sender, amount);
    }

    function claimRewards() external nonReentrant updateReward(msg.sender) {
        uint256 reward = rewards[msg.sender];
        if (reward == 0) revert ZeroAmount();
        rewards[msg.sender] = 0;
        (bool ok, ) = payable(msg.sender).call{value: reward}("");
        if (!ok) revert TransferFailed();
        emit RewardClaimed(msg.sender, reward);
    }

    /// @notice Anyone or owner can fund real QMS reward pools for a duration (seconds).
    function fundRewards(uint256 durationSeconds) external payable onlyOwner updateReward(address(0)) {
        require(msg.value > 0 && durationSeconds >= 60, "Invalid reward params");
        if (block.timestamp >= periodFinish) {
            rewardRatePerSecond = msg.value / durationSeconds;
        } else {
            uint256 remaining = periodFinish - block.timestamp;
            uint256 leftover = remaining * rewardRatePerSecond;
            rewardRatePerSecond = (msg.value + leftover) / durationSeconds;
        }
        lastUpdateTime = block.timestamp;
        periodFinish = block.timestamp + durationSeconds;
        emit RewardFunded(msg.value, durationSeconds, rewardRatePerSecond);
    }

    function getVaultStats()
        external
        view
        returns (
            uint256 _totalStaked,
            uint256 _rewardRatePerSecond,
            uint256 _periodFinish,
            uint256 _aprBps
        )
    {
        _totalStaked = totalStaked;
        _rewardRatePerSecond = block.timestamp < periodFinish ? rewardRatePerSecond : 0;
        _periodFinish = periodFinish;
        _aprBps = totalStaked > 0 && block.timestamp < periodFinish
            ? (rewardRatePerSecond * 365 days * 10000) / totalStaked
            : 0;
    }
}
