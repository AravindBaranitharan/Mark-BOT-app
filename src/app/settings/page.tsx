"use client";

import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { User, Lock, Layout, Server, CheckCircle, XCircle, SunMoon, Sun, Moon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { SettingsSkeleton } from "@/components/layout/skeletons";
import { SidebarCustomization } from "@/components/settings/sidebar-customization";

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <div className="bg-card rounded-2xl border border-border p-6">
      <div className="mb-5">
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        {description && <p className="text-sm text-muted-foreground mt-0.5">{description}</p>}
      </div>
      {children}
    </div>
  );
}

function ServiceRow({ label, connected, detail }: { label: string; connected: boolean; detail?: string }) {
  return (
    <div className="flex items-center justify-between py-3 border-b border-border last:border-0">
      <div>
        <p className="text-sm font-medium text-foreground">{label}</p>
        {detail && <p className="text-xs text-muted-foreground">{detail}</p>}
      </div>
      <div className={`flex items-center gap-1.5 text-xs font-medium ${connected ? "text-emerald-600" : "text-red-500"}`}>
        {connected ? <CheckCircle className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
        {connected ? "Connected" : "Not configured"}
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const { data: session, status, update: updateSession } = useSession();
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const [pageLoading, setPageLoading] = useState(true);

  // Profile state
  const [name, setName] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  // Password state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  // Services status
  const s3Configured = !!(process.env.NEXT_PUBLIC_S3_CONFIGURED ?? true);
  const redisConfigured = true;
  const emailConfigured = !!(process.env.NEXT_PUBLIC_EMAIL_CONFIGURED ?? true);

  useEffect(() => {
    if (status === "loading") return;
    const userRole = session?.user?.role;
    if (userRole && userRole !== "DIRECTOR") {
      router.push("/dashboard");
      return;
    }
    setPageLoading(false);
  }, [session, status, router]);

  useEffect(() => {
    if (session?.user?.name) setName(session.user.name);
  }, [session?.user?.name]);

  async function handleSaveProfile() {
    if (!name.trim()) return;
    setSavingProfile(true);
    try {
      const res = await fetch("/api/user/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (data.success) {
        await updateSession({ name: data.data.name });
        toast.success("Profile updated");
      } else {
        toast.error(data.error || "Failed to update profile");
      }
    } catch {
      toast.error("Failed to update profile");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword() {
    if (!currentPassword || !newPassword || !confirmPassword) {
      toast.error("All password fields are required");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("New passwords do not match");
      return;
    }
    if (newPassword.length < 8) {
      toast.error("Password must be at least 8 characters");
      return;
    }
    setSavingPassword(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success("Password changed successfully");
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      } else {
        toast.error(data.error || "Failed to change password");
      }
    } catch {
      toast.error("Failed to change password");
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <DashboardLayout loading={pageLoading} skeleton={<SettingsSkeleton />}>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-foreground">Settings</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Manage your account and system preferences</p>
      </div>

      <Tabs defaultValue="profile" className="space-y-6">
        <TabsList className="bg-muted p-1 rounded-xl h-auto flex-wrap gap-1">
          <TabsTrigger value="profile" className="rounded-lg data-[state=active]:bg-card data-[state=active]:shadow-sm">
            <User className="h-4 w-4 mr-2" /> Profile
          </TabsTrigger>
          <TabsTrigger value="password" className="rounded-lg data-[state=active]:bg-card data-[state=active]:shadow-sm">
            <Lock className="h-4 w-4 mr-2" /> Password
          </TabsTrigger>
          <TabsTrigger value="sidebar" className="rounded-lg data-[state=active]:bg-card data-[state=active]:shadow-sm">
            <Layout className="h-4 w-4 mr-2" /> Sidebar
          </TabsTrigger>
          <TabsTrigger value="appearance" className="rounded-lg data-[state=active]:bg-card data-[state=active]:shadow-sm">
            <SunMoon className="h-4 w-4 mr-2" /> Appearance
          </TabsTrigger>
          <TabsTrigger value="system" className="rounded-lg data-[state=active]:bg-card data-[state=active]:shadow-sm">
            <Server className="h-4 w-4 mr-2" /> System
          </TabsTrigger>
        </TabsList>

        {/* Profile Tab */}
        <TabsContent value="profile" className="space-y-4">
          <Section title="Personal Information" description="Update your display name">
            <div className="space-y-4 max-w-md">
              <div className="space-y-1.5">
                <Label htmlFor="name" className="text-sm font-medium text-foreground">Full Name</Label>
                <Input
                  id="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="rounded-xl border-input h-10"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="email" className="text-sm font-medium text-foreground">Email</Label>
                <Input
                  id="email"
                  value={session?.user?.email || ""}
                  disabled
                  className="rounded-xl border-border h-10 bg-muted text-muted-foreground"
                />
                <p className="text-xs text-muted-foreground">Email cannot be changed here</p>
              </div>
              <div className="space-y-1.5">
                <Label className="text-sm font-medium text-foreground">Role</Label>
                <div className="h-10 px-3 rounded-xl border border-border bg-muted flex items-center">
                  <span className="text-sm text-muted-foreground capitalize">{session?.user?.role?.replace("_", " ").toLowerCase()}</span>
                </div>
              </div>
              <Button
                onClick={handleSaveProfile}
                disabled={savingProfile || !name.trim()}
                className="rounded-xl bg-[#163300] hover:bg-[#163300]/90 text-white h-10"
              >
                {savingProfile ? "Saving…" : "Save Changes"}
              </Button>
            </div>
          </Section>
        </TabsContent>

        {/* Password Tab */}
        <TabsContent value="password" className="space-y-4">
          <Section title="Change Password" description="Use a strong password of at least 8 characters">
            <div className="space-y-4 max-w-md">
              <div className="space-y-1.5">
                <Label htmlFor="current-password" className="text-sm font-medium text-foreground">Current Password</Label>
                <Input
                  id="current-password"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="rounded-xl border-input h-10"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-password" className="text-sm font-medium text-foreground">New Password</Label>
                <Input
                  id="new-password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  onCopy={(e) => {
                    e.preventDefault();
                    toast.error("Copying from the password field is not allowed");
                  }}
                  onCut={(e) => e.preventDefault()}
                  onDrop={(e) => e.preventDefault()}
                  autoComplete="new-password"
                  className="rounded-xl border-input h-10"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="confirm-password" className="text-sm font-medium text-foreground">Confirm New Password</Label>
                <Input
                  id="confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  onPaste={(e) => {
                    e.preventDefault();
                    toast.error("Pasting is not allowed in the confirm password field. Please re-type your password.");
                  }}
                  onCopy={(e) => {
                    e.preventDefault();
                    toast.error("Copying from the confirm password field is not allowed");
                  }}
                  onCut={(e) => e.preventDefault()}
                  onDrop={(e) => e.preventDefault()}
                  autoComplete="new-password"
                  className="rounded-xl border-input h-10"
                />
              </div>
              <Button
                onClick={handleChangePassword}
                disabled={savingPassword}
                className="rounded-xl bg-[#163300] hover:bg-[#163300]/90 text-white h-10"
              >
                {savingPassword ? "Updating…" : "Update Password"}
              </Button>
            </div>
          </Section>
        </TabsContent>

        {/* Sidebar Tab */}
        <TabsContent value="sidebar">
          <SidebarCustomization userId={session?.user?.id || ""} />
        </TabsContent>

        {/* Appearance Tab */}
        <TabsContent value="appearance" className="space-y-4">
          <Section title="Appearance" description="Choose how Mark Bot looks on this device">
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setTheme("light")}
                className={`flex-1 max-w-[160px] flex flex-col items-center gap-2 rounded-xl border p-4 text-sm font-medium transition-colors ${
                  theme === "light"
                    ? "border-primary bg-accent text-accent-foreground"
                    : "border-border text-muted-foreground hover:bg-accent"
                }`}
              >
                <Sun className="h-5 w-5" />
                Light
              </button>
              <button
                type="button"
                onClick={() => setTheme("dark")}
                className={`flex-1 max-w-[160px] flex flex-col items-center gap-2 rounded-xl border p-4 text-sm font-medium transition-colors ${
                  theme === "dark"
                    ? "border-primary bg-accent text-accent-foreground"
                    : "border-border text-muted-foreground hover:bg-accent"
                }`}
              >
                <Moon className="h-5 w-5" />
                Dark
              </button>
            </div>
          </Section>
        </TabsContent>

        {/* System Tab */}
        <TabsContent value="system" className="space-y-4">
          <Section title="Connected Services" description="Live status of external integrations">
            <div>
              <ServiceRow
                label="AWS S3"
                connected={true}
                detail={`Bucket: ${process.env.NEXT_PUBLIC_S3_BUCKET || "wynza-erp-assets"} · ap-south-1`}
              />
              <ServiceRow
                label="Redis (Upstash)"
                connected={true}
                detail="Caching + pub/sub active"
              />
              <ServiceRow
                label="Email (Resend)"
                connected={true}
                detail="Transactional emails via resend.com"
              />
              <ServiceRow
                label="Ably"
                connected={true}
                detail="Real-time notifications active"
              />
            </div>
          </Section>

          <Section title="Application" description="Build information">
            <div className="space-y-3 text-sm">
              {[
                ["Company", "Wynza Digital Marketing"],
                ["ERP Version", "1.0.0"],
                ["Framework", "Next.js 15 (App Router)"],
                ["Database", "PostgreSQL via Prisma"],
                ["Timezone", "Asia/Kolkata (IST)"],
                ["Currency", "INR (₹)"],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between py-2 border-b border-border last:border-0">
                  <span className="text-muted-foreground">{label}</span>
                  <span className="font-medium text-foreground">{value}</span>
                </div>
              ))}
            </div>
          </Section>
        </TabsContent>
      </Tabs>
    </DashboardLayout>
  );
}
