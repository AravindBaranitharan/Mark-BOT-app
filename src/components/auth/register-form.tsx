"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { registerSchema } from "@/lib/validations";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2 } from "lucide-react";
import { UserRole } from "@/lib/validations";

interface RegisterFormData {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}

export function RegisterForm() {
  const [isLoading, setIsLoading] = useState(false);
  const router = useRouter();

  const form = useForm<RegisterFormData>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      name: "",
      email: "",
      password: "",
      role: UserRole.TEAM_MEMBER,
    },
  });

  const onSubmit = async (data: RegisterFormData) => {
    setIsLoading(true);
    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const result = await response.json();
      if (result.success) {
        toast.success("Account created successfully!");
        router.push("/auth/login");
      } else {
        toast.error(result.error || "Failed to create account");
      }
    } catch {
      toast.error("An error occurred. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full max-w-sm space-y-5">
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-[#454745] text-sm font-medium">
                  Full Name
                </FormLabel>
                <FormControl>
                  <Input
                    placeholder="Your full name"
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
                  <Input
                    type="password"
                    placeholder="Create a password"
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
            name="role"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-[#454745] text-sm font-medium">
                  Role
                </FormLabel>
                <Select onValueChange={field.onChange} defaultValue={field.value}>
                  <FormControl>
                    <SelectTrigger className="h-11 rounded-xl border-[rgba(14,15,12,0.15)] text-[#0E0F0C] focus:ring-[#9FE870]">
                      <SelectValue placeholder="Select your role" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value={UserRole.DIRECTOR}>Director</SelectItem>
                    <SelectItem value={UserRole.PROJECT_MANAGER}>Project Manager</SelectItem>
                    <SelectItem value={UserRole.TEAM_MANAGER}>Team Manager</SelectItem>
                    <SelectItem value={UserRole.TEAM_MEMBER}>Team Member</SelectItem>
                    <SelectItem value={UserRole.ACCOUNTANT}>Accountant</SelectItem>
                  </SelectContent>
                </Select>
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
                Creating account…
              </>
            ) : (
              "Create account"
            )}
          </Button>
        </form>
      </Form>

      <div className="text-center text-sm">
        <span className="text-[#6A6C6A]">Already have an account? </span>
        <a
          href="/auth/login"
          className="text-[#163300] font-semibold hover:underline transition-all"
        >
          Sign in
        </a>
      </div>
    </div>
  );
}
