"use client";

import { Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useClientTeamMembers } from "./use-client-team-members";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface Person {
  id: string;
  name: string | null;
  email: string;
  avatar: string | null;
  title?: string | null;
  teamRole?: string;
}

const initials = (p: Person) =>
  (p.name || p.email)
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join("");

function PersonRow({ person, label }: { person: Person; label?: string }) {
  return (
    <div className="flex items-center gap-3">
      <Avatar className="h-8 w-8">
        {person.avatar && <AvatarImage src={person.avatar} alt="" />}
        <AvatarFallback className="text-xs">{initials(person)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium truncate">{person.name || person.email}</p>
        <p className="text-xs text-muted-foreground truncate">{person.title || person.email}</p>
      </div>
      {label && (
        <Badge variant="secondary" className="shrink-0">
          {label}
        </Badge>
      )}
    </div>
  );
}

export function ClientTeamCard({ clientId }: { clientId: string }) {
  const { team, loading, error } = useClientTeamMembers(clientId);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center space-x-2">
          <Users className="h-5 w-5" />
          <span>Assigned Team</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading team…</p>
        ) : error ? (
          <p className="text-sm text-muted-foreground">Couldn&apos;t load the team.</p>
        ) : !team ? (
          <p className="text-sm text-muted-foreground">No team assigned to this client yet.</p>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: team.color || "#3b82f6" }}
              />
              <span className="text-sm font-semibold">{team.name}</span>
              <span className="text-xs text-muted-foreground">
                {team.members.length} member
                {team.members.length === 1 ? "" : "s"}
              </span>
            </div>
            {team.members.map((m) => (
              <PersonRow
                key={m.id}
                person={m}
                label={m.teamRole === "manager" ? "Manager" : undefined}
              />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
