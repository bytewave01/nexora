import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "@/lib/auth/session";
import { dbStore, getStorageMode } from "@/lib/db/store";

const contactSchema = z.object({
  label: z.string().trim().min(1, "Label is required").max(40),
  contactAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/, "Invalid EVM address"),
  note: z.string().trim().max(120).optional().nullable(),
});

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({
      supabaseConfigured: true,
      storageMode: getStorageMode(),
      authenticated: false,
      contacts: [],
    });
  }
  const contacts = await dbStore.listContacts(session.walletAddress);
  return NextResponse.json({
    supabaseConfigured: true,
    storageMode: getStorageMode(),
    authenticated: true,
    contacts,
  });
}

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in with your wallet first." }, { status: 401 });
  }
  try {
    const parsed = contactSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid contact." },
        { status: 400 }
      );
    }
    const contact = await dbStore.saveContact({
      ownerWallet: session.walletAddress,
      label: parsed.data.label,
      contactAddress: parsed.data.contactAddress.toLowerCase(),
      note: parsed.data.note || null,
    });
    return NextResponse.json({ contact }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Failed to save contact." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in with your wallet first." }, { status: 401 });
  }
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing contact id." }, { status: 400 });
  }
  await dbStore.deleteContact(session.walletAddress, id);
  return NextResponse.json({ ok: true });
}
