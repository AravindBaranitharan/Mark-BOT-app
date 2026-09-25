"use client";

import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";

interface Contact {
  name: string;
  designation: string;
  phone: string;
  email: string;
}

interface ClientInfo {
  name: string;
  company: string | null;
  email: string;
  phone: string | null;
  address: string | null;
}

const emptyContact = (): Contact => ({ name: "", designation: "", phone: "", email: "" });

const inputClass =
  "w-full text-sm rounded-xl border border-[rgba(14,15,12,0.15)] p-2.5 focus:outline-none focus:ring-2 focus:ring-[#9FE870]";

export default function ClientProfilePage() {
  const [loading, setLoading] = useState(true);
  const [loginEmail, setLoginEmail] = useState("");
  const [client, setClient] = useState<ClientInfo | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [savingContacts, setSavingContacts] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    fetch("/api/client-portal/profile")
      .then((r) => r.json())
      .then((d) => {
        setLoginEmail(d.account?.email || "");
        setClient(d.client || null);
        const list = (d.client?.pointsOfContact || []) as Partial<Contact>[];
        setContacts(
          list.map((c) => ({
            name: c.name || "",
            designation: c.designation || "",
            phone: c.phone || "",
            email: c.email || "",
          })),
        );
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const updateContact = (i: number, patch: Partial<Contact>) =>
    setContacts((prev) => prev.map((c, idx) => (idx === i ? { ...c, ...patch } : c)));

  const saveContacts = async () => {
    setSavingContacts(true);
    try {
      const res = await fetch("/api/client-portal/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contacts }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Could not save contacts");
        return;
      }
      toast.success("Contacts updated");
    } catch {
      toast.error("Could not save contacts");
    } finally {
      setSavingContacts(false);
    }
  };

  const changePassword = async () => {
    if (newPassword.length < 8) {
      toast.error("New password must be at least 8 characters");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("New passwords do not match");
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
      if (!res.ok || !data.success) {
        toast.error(data.error || "Could not change password");
        return;
      }
      toast.success("Password changed");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch {
      toast.error("Could not change password");
    } finally {
      setSavingPassword(false);
    }
  };

  const card = "bg-white rounded-2xl border border-[rgba(14,15,12,0.12)] p-5 space-y-4";

  return (
    <DashboardLayout loading={loading}>
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#0E0F0C]">Profile</h1>
          <p className="text-sm text-[#6A6C6A] mt-1">
            Manage your contacts and keep your account secure.
          </p>
        </div>

        {/* Account */}
        <div className={card}>
          <h2 className="text-sm font-semibold text-[#0E0F0C]">Account</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-xs text-[#6A6C6A]">Business</p>
              <p className="font-medium text-[#0E0F0C]">
                {client?.company || client?.name || "—"}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#6A6C6A]">Login email</p>
              <p className="font-medium text-[#0E0F0C]">{loginEmail || "—"}</p>
            </div>
            <div>
              <p className="text-xs text-[#6A6C6A]">Phone</p>
              <p className="font-medium text-[#0E0F0C]">{client?.phone || "—"}</p>
            </div>
            <div>
              <p className="text-xs text-[#6A6C6A]">Address</p>
              <p className="font-medium text-[#0E0F0C]">{client?.address || "—"}</p>
            </div>
          </div>
          <p className="text-xs text-[#6A6C6A]">
            To change your business name, login email or address, contact your team.
          </p>
        </div>

        {/* Contacts */}
        <div className={card}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0E0F0C]">Points of contact</h2>
            <button
              onClick={() => setContacts((prev) => [...prev, emptyContact()])}
              disabled={contacts.length >= 10}
              className="flex items-center gap-1 text-sm font-semibold px-3 py-1.5 rounded-full border border-[rgba(14,15,12,0.15)] hover:bg-gray-50 disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" /> Add contact
            </button>
          </div>

          {contacts.length === 0 && (
            <p className="text-sm text-[#6A6C6A]">No contacts yet. Add someone your team can reach.</p>
          )}

          {contacts.map((c, i) => (
            <div
              key={i}
              className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-xl bg-[rgba(22,51,0,0.04)] p-3"
            >
              <input
                aria-label={`Contact ${i + 1} name`}
                placeholder="Name"
                value={c.name}
                onChange={(e) => updateContact(i, { name: e.target.value })}
                className={inputClass}
              />
              <input
                aria-label={`Contact ${i + 1} role`}
                placeholder="Role / designation"
                value={c.designation}
                onChange={(e) => updateContact(i, { designation: e.target.value })}
                className={inputClass}
              />
              <input
                aria-label={`Contact ${i + 1} phone`}
                placeholder="Phone"
                value={c.phone}
                onChange={(e) => updateContact(i, { phone: e.target.value })}
                className={inputClass}
              />
              <div className="flex gap-2">
                <input
                  aria-label={`Contact ${i + 1} email`}
                  placeholder="Email"
                  value={c.email}
                  onChange={(e) => updateContact(i, { email: e.target.value })}
                  className={inputClass}
                />
                <button
                  aria-label={`Remove contact ${i + 1}`}
                  onClick={() => setContacts((prev) => prev.filter((_, idx) => idx !== i))}
                  className="p-2 rounded-full text-[#6A6C6A] hover:text-red-600 hover:bg-red-50 shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}

          <button
            onClick={saveContacts}
            disabled={savingContacts || contacts.length === 0}
            className="text-sm font-semibold px-5 py-2 rounded-full bg-[#9FE870] text-[#163300] hover:bg-[#8DD860] disabled:opacity-50 transition-colors"
          >
            {savingContacts ? "Saving…" : "Save contacts"}
          </button>
        </div>

        {/* Password */}
        <div className={card}>
          <h2 className="text-sm font-semibold text-[#0E0F0C]">Change password</h2>
          <div className="space-y-3 max-w-sm">
            <input
              type="password"
              aria-label="Current password"
              placeholder="Current password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className={inputClass}
            />
            <input
              type="password"
              aria-label="New password"
              placeholder="New password (min 8 characters)"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className={inputClass}
            />
            <input
              type="password"
              aria-label="Confirm new password"
              placeholder="Confirm new password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className={inputClass}
            />
          </div>
          <button
            onClick={changePassword}
            disabled={savingPassword || !currentPassword || !newPassword}
            className="text-sm font-semibold px-5 py-2 rounded-full bg-[#163300] text-white hover:bg-[#0E2200] disabled:opacity-50 transition-colors"
          >
            {savingPassword ? "Updating…" : "Update password"}
          </button>
        </div>
      </div>
    </DashboardLayout>
  );
}
