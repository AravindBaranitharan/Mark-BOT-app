import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center bg-white">
      <div className="w-16 h-16 rounded-2xl bg-[#9FE870]/20 flex items-center justify-center mb-2">
        <span className="text-3xl font-black text-[#163300]">?</span>
      </div>
      <h1 className="text-2xl font-bold text-[#0E0F0C]">Page not found</h1>
      <p className="text-sm text-[#6A6C6A] max-w-xs">
        The page you're looking for doesn't exist or you don't have access to it.
      </p>
      <Link
        href="/dashboard"
        className="mt-2 inline-flex items-center px-5 py-2.5 rounded-xl bg-[#163300] text-[#9FE870] text-sm font-semibold hover:bg-[#163300]/90 transition-colors"
      >
        Go to Dashboard
      </Link>
    </div>
  );
}
