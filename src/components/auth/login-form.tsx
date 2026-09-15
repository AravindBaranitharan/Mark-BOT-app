"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { signIn, useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { loginSchema } from "@/lib/validations";
import { UserRole } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Loader2, Eye, EyeOff } from "lucide-react";
import { ForcePasswordChangeDialog } from "./force-password-change-dialog";

interface LoginFormData {
  email: string;
  password: string;
}

export function LoginForm() {
  const [isLoading, setIsLoading] = useState(false);
  const [showPasswordChangeDialog, setShowPasswordChangeDialog] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const router = useRouter();
  const { data: session, update } = useSession();

  const form = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = async (data: LoginFormData) => {
    setIsLoading(true);
    try {
      const result = await signIn("credentials", {
        email: data.email,
        password: data.password,
        redirect: false,
      });

      if (result?.error) {
        const err = String(result.error);
        if (err.includes("WORKSPACE_SUSPENDED")) {
          toast.error("Your workspace is suspended. Contact support to reactivate.");
        } else if (err.includes("WORKSPACE_CANCELLED")) {
          toast.error("This workspace has been cancelled. Contact support.");
        } else if (err.includes("TRIAL_EXPIRED")) {
          toast.error("Your trial has expired. Contact your account manager to continue.");
        } else if (err.includes("SUBSCRIPTION_EXPIRED")) {
          toast.error("Your subscription has expired. Contact your account manager to renew.");
        } else if (err.includes("RATE_LIMITED")) {
          toast.error("Too many login attempts. Please wait a minute and try again.");
        } else {
          toast.error("Invalid credentials. Please try again.");
        }
        setIsLoading(false);
      } else {
        const updatedSession = await update();
        const requiresPasswordChange =
          (updatedSession?.user as { requirePasswordChange?: boolean })
            ?.requirePasswordChange ?? false;

        if (requiresPasswordChange) {
          toast.success("Login successful! Please change your password.");
          setShowPasswordChangeDialog(true);
          setIsLoading(false);
        } else {
          toast.success("Login successful!");
          router.refresh();
          await new Promise((resolve) => setTimeout(resolve, 100));
          const userRole = updatedSession?.user?.role as UserRole;
          if (userRole === UserRole.SUPER_ADMIN) {
            router.replace("/super-admin");
          } else if (userRole === UserRole.TEAM_MANAGER || userRole === UserRole.TEAM_MEMBER) {
            router.replace("/teams");
          } else if (userRole === UserRole.CLIENT) {
            router.replace("/client-portal");
          } else {
            router.replace("/dashboard");
          }
        }
      }
    } catch {
      toast.error("An error occurred. Please try again.");
      setIsLoading(false);
    }
  };

  const handlePasswordChanged = async () => {
    setShowPasswordChangeDialog(false);
    const updatedSession = await update();
    toast.success("Password changed successfully!");
    await new Promise((resolve) => setTimeout(resolve, 100));
    const userRole = updatedSession?.user?.role as UserRole;
    if (userRole === UserRole.SUPER_ADMIN) {
      router.replace("/super-admin");
    } else if (userRole === UserRole.TEAM_MANAGER || userRole === UserRole.TEAM_MEMBER) {
      router.replace("/teams");
    } else if (userRole === UserRole.CLIENT) {
      router.replace("/client-portal");
    } else {
      router.replace("/dashboard");
    }
    router.refresh();
  };

  return (
    <>
      <div className="w-full max-w-sm space-y-5">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-[#454745] text-sm font-medium">
                    Email address
                  </FormLabel>
                  <FormControl>
                    <Input
                      type="email"
                      placeholder="you@company.com"
                      className="h-11 rounded-xl bg-white border-[rgba(14,15,12,0.15)] text-[#0E0F0C] placeholder:text-[#6A6C6A] focus-visible:ring-[#9FE870] focus-visible:border-[#9FE870] focus-visible:ring-2 transition-all"
                      {...field}
                      disabled={isLoading}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-[#454745] text-sm font-medium">
                    Password
                  </FormLabel>
                  <FormControl>
                    <div className="relative">
                      <Input
                        type={showPassword ? "text" : "password"}
                        placeholder="Enter your password"
                        className="h-11 rounded-xl bg-white border-[rgba(14,15,12,0.15)] text-[#0E0F0C] placeholder:text-[#6A6C6A] focus-visible:ring-[#9FE870] focus-visible:border-[#9FE870] focus-visible:ring-2 transition-all pr-11"
                        {...field}
                        disabled={isLoading}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((p) => !p)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6A6C6A] hover:text-[#163300] transition-colors"
                        tabIndex={-1}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <Button
              type="submit"
              className="w-full h-11 rounded-xl bg-[#9FE870] hover:bg-[#8DD860] text-[#163300] font-semibold text-base transition-all duration-200 mt-2"
              disabled={isLoading}
            >
              {isLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Signing in…
                </>
              ) : (
                "Sign in"
              )}
            </Button>
          </form>
        </Form>

        <div className="text-center text-sm">
          <span className="text-[#6A6C6A]">Don&apos;t have an account? </span>
          <a
            href="/auth/register"
            className="text-[#163300] font-semibold hover:underline transition-all"
          >
            Sign up
          </a>
        </div>
      </div>

      <ForcePasswordChangeDialog
        open={showPasswordChangeDialog}
        onPasswordChanged={handlePasswordChanged}
      />
    </>
  );
}
