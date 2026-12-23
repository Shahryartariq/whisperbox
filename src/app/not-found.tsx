import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="py-10">
      <h1 className="text-4xl font-extrabold">This page doesn&apos;t exist.</h1>
      <p className="mt-3 text-haze">The address may be mistyped, or the page may have moved.</p>
      <Link href="/" className="mt-6 inline-block font-bold text-blush underline underline-offset-4">
        Go to the home page
      </Link>
    </div>
  );
}
