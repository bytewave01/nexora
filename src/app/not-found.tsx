import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-16">
      <Card className="p-8 text-center">
        <CardContent className="p-0 space-y-4">
          <p className="font-mono text-4xl font-extrabold bg-gradient-to-r from-violet-600 to-cyan-500 bg-clip-text text-transparent">
            404
          </p>
          <h2 className="text-xl font-bold text-[#0B1B3F]">Page not found</h2>
          <p className="text-sm text-slate-500">
            The requested NEXORA route does not exist or may have moved.
          </p>
          <Link href="/" className="inline-block pt-2">
            <Button>Back to Home</Button>
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
