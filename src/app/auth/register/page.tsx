import { RegisterForm } from "@/components/auth/register-form";

export default function RegisterPage() {
  return (
    <div className="min-h-screen w-full flex">

      {/* ── LEFT PANEL — bold green hero ─────────────────────────────── */}
      <div className="hidden lg:flex lg:w-[58%] bg-[#9FE870] relative overflow-hidden flex-col p-14 justify-between">

        {/* Decorative circles */}
        <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-[#163300]/10 pointer-events-none" />
        <div className="absolute top-1/3 -right-16 w-56 h-56 rounded-full bg-[#163300]/8 pointer-events-none" />
        <div className="absolute -bottom-20 -left-20 w-80 h-80 rounded-full bg-[#163300]/8 pointer-events-none" />
        <div className="absolute bottom-32 right-12 w-32 h-32 rounded-full bg-[#163300]/12 pointer-events-none" />

        {/* Logo */}
        <div />

        {/* Main headline */}
        <div className="relative z-10 space-y-8">
          <div>
            <h1
              className="text-[#163300] uppercase leading-[0.95] tracking-[-0.01em]"
              style={{
                fontFamily: "var(--font-display, 'Barlow Condensed', sans-serif)",
                fontWeight: 900,
                fontSize: "clamp(4rem, 8vw, 7rem)",
              }}
            >
              JOIN THE<br />CONTENT<br />REVOLUTION
            </h1>
            <p className="mt-6 text-[#163300]/70 text-lg font-medium max-w-sm leading-relaxed">
              Create your account and start managing your digital marketing
              operations in minutes.
            </p>
          </div>

          {/* Feature list */}
          <div className="space-y-3">
            {[
              "Free to get started",
              "Role-based access control",
              "Real-time team collaboration",
              "Comprehensive reporting",
            ].map((feature) => (
              <div key={feature} className="flex items-center gap-3">
                <div className="w-6 h-6 rounded-full bg-[#163300] flex items-center justify-center flex-shrink-0">
                  <svg
                    className="w-3 h-3 text-[#9FE870]"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={3}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                </div>
                <span className="text-[#163300] font-medium">{feature}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom stats */}
        <div className="relative z-10 flex gap-10">
          {[
            { value: "100+", label: "Clients managed" },
            { value: "50+", label: "Team members" },
            { value: "1000+", label: "Shoots tracked" },
          ].map(({ value, label }) => (
            <div key={label}>
              <div
                className="text-[#163300] font-bold text-2xl"
                style={{
                fontFamily: "var(--font-display, 'Barlow Condensed', sans-serif)",
                fontWeight: 900,
              }}
              >
                {value}
              </div>
              <div className="text-[#163300]/60 text-sm mt-0.5">{label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* ── RIGHT PANEL — register form ───────────────────────────────── */}
      <div className="flex-1 flex flex-col items-center justify-center bg-white px-6 py-12 relative overflow-y-auto">

        {/* Mobile-only branding */}
        <div className="lg:hidden text-center mb-8">
          <p className="text-[#163300] font-semibold mt-1 text-sm">Digital Marketing</p>
          <p className="text-[#6A6C6A] text-sm mt-1">Content Production Management System</p>
        </div>

        {/* Desktop welcome text */}
        <div className="hidden lg:block text-center mb-8 w-full max-w-sm">
          <p className="text-xs font-semibold text-[#163300] uppercase tracking-widest mb-3">
            Get started today
          </p>
          <h2 className="text-3xl font-bold text-[#0E0F0C] leading-tight">
            Create your account
          </h2>
          <p className="text-[#6A6C6A] text-sm mt-2">
            Join your team on Mark Bot
          </p>
        </div>

        <RegisterForm />

        <p className="hidden lg:block absolute bottom-8 text-xs text-[#6A6C6A] text-center px-8">
          © {new Date().getFullYear()} Mark Bot Digital Marketing. All rights reserved.
        </p>
      </div>
    </div>
  );
}
