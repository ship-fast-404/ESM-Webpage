import Link from "next/link";

export default function NotFound() {
  return (
    <div className="container-page py-32 text-center">
      <p className="eyebrow">404</p>
      <h1 className="mt-3 text-4xl">This page does not exist.</h1>
      <Link href="/" className="btn-primary mt-8">Back to the overview</Link>
    </div>
  );
}
