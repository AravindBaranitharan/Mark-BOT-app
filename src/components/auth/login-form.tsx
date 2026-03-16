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
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Loader2 } from "lucide-react";
import { ForcePasswordChangeDialog } from "./force-password-change-dialog";

interface LoginFormData {
  email: string;
  password: string;
}

export function LoginForm() {
  const [isLoading, setIsLoading] = useState(false);
  const [showPasswordChangeDialog, setShowPasswordChangeDialog] =
    useState(false);
  const router = useRouter();
  const { data: session, update } = useSession();

  const form = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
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
        toast.error("Invalid credentials. Please try again.");
        setIsLoading(false);
      } else {
        // Ensure session is up-to-date before checking password requirements
        const updatedSession = await update();
        const requiresPasswordChange =
          (updatedSession?.user as { requirePasswordChange?: boolean })?.requirePasswordChange ?? false;

        if (requiresPasswordChange) {
          // Show password change dialog on login page
          toast.success("Login successful! Please change your password.");
          setShowPasswordChangeDialog(true);
          setIsLoading(false);
        } else {
          // Normal login flow
          toast.success("Login successful!");
          // Refresh router to ensure middleware sees the new session
          router.refresh();
          // Small delay to ensure session cookie is set
          await new Promise((resolve) => setTimeout(resolve, 100));
          
          // Redirect based on user role
          const userRole = updatedSession?.user?.role as UserRole;
          if (userRole === UserRole.TEAM_MANAGER || userRole === UserRole.TEAM_MEMBER) {
            router.replace("/teams");
          } else {
            router.replace("/dashboard");
          }
        }
      }
    } catch (error) {
      toast.error("An error occurred. Please try again.");
      setIsLoading(false);
    }
  };

  const handlePasswordChanged = async () => {
    // Close the dialog
    setShowPasswordChangeDialog(false);

    // Update the session to get latest user data
    const updatedSession = await update();

    // Show success toast
    toast.success("Password changed successfully!");

    // Small delay to ensure session is updated
    await new Promise((resolve) => setTimeout(resolve, 100));

    // Navigate based on user role
    const userRole = updatedSession?.user?.role as UserRole;
    if (userRole === UserRole.TEAM_MANAGER || userRole === UserRole.TEAM_MEMBER) {
      router.replace("/teams");
    } else {
      router.replace("/dashboard");
    }
    
    // Refresh router to ensure middleware sees the new session
    router.refresh();
  };

  return (
    <>
      <Card className="w-full max-w-md mx-auto bg-[#141414] border-[#D4A843]/20 shadow-2xl shadow-[#D4A843]/5">
        <CardHeader className="space-y-1">
          <CardTitle className="text-xl sm:text-2xl lg:text-3xl font-bold text-center text-white">
            Sign In
          </CardTitle>
          <CardDescription className="text-xs sm:text-sm text-center text-gray-400">
            Enter your credentials to access your account
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-gray-300">Email</FormLabel>
                    <FormControl>
                      <Input
                        type="email"
                        placeholder="Enter your email"
                        className="bg-[#1a1a1a] border-[#D4A843]/20 text-white placeholder:text-gray-500 focus:border-[#D4A843] focus:ring-[#D4A843]/30"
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
                    <FormLabel className="text-gray-300">Password</FormLabel>
                    <FormControl>
                      <Input
                        type="password"
                        placeholder="Enter your password"
                        className="bg-[#1a1a1a] border-[#D4A843]/20 text-white placeholder:text-gray-500 focus:border-[#D4A843] focus:ring-[#D4A843]/30"
                        {...field}
                        disabled={isLoading}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <Button type="submit" className="w-full bg-gradient-to-r from-[#B8860B] to-[#D4A843] hover:from-[#D4A843] hover:to-[#F5C842] text-black font-semibold transition-all duration-300" disabled={isLoading}>
                {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Sign In
              </Button>
            </form>
          </Form>
          <div className="mt-4 text-center text-xs sm:text-sm">
            <span className="text-gray-500">
              Don&apos;t have an account?{" "}
            </span>
            <Button variant="link" className="p-0 h-auto text-xs sm:text-sm text-[#D4A843] hover:text-[#F5C842]" asChild>
              <a href="/auth/register">Sign up</a>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Password Change Dialog */}
      <ForcePasswordChangeDialog
        open={showPasswordChangeDialog}
        onPasswordChanged={handlePasswordChanged}
      />
    </>
  );
}
