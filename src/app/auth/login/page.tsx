import { LoginForm } from "@/components/auth/login-form";

export default function LoginPage() {
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[#0a0a0a] relative overflow-hidden">
      {/* Golden gradient glow effects */}
      <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-gradient-to-bl from-[#D4A843]/20 via-[#F5C842]/8 to-transparent rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-[300px] h-[300px] bg-gradient-to-tr from-[#B8860B]/10 via-transparent to-transparent rounded-full blur-3xl pointer-events-none" />
      <div className="w-full max-w-md mx-auto py-12 px-4 sm:px-6 lg:px-8 relative z-10">
        <div className="text-center mb-6 sm:mb-8">
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-white tracking-tight">
            Wynza
          </h1>
          <p className="text-sm sm:text-base text-[#D4A843] mt-1 font-medium tracking-wide">
            Digital Marketing
          </p>
          <p className="text-xs sm:text-sm text-gray-400 mt-2">
            Content Production Management System
          </p>
        </div>
        <LoginForm />
      </div>
    </div>
  );
}
