"use client";

import { useState, useEffect, useRef } from "react";
import { logger } from "@/lib/logger";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {
  Home,
  Play,
  ScrollText,
  Calendar,
  Users,
  User,
  DollarSign,
  BarChart3,
  History,
  UserCheck,
  GripVertical,
  Save,
  X,
  RotateCcw,
} from "lucide-react";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
  DragStartEvent,
  DragOverlay,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

// Sidebar item definitions
const SIDEBAR_ITEMS = {
  dashboard: {
    name: "Dashboard",
    href: "/dashboard",
    icon: Home,
    section: "Production",
    optional: false,
  },
  assets: {
    name: "Assets",
    href: "/assets",
    icon: Play,
    section: "Production",
    optional: true,
  },
  scripts: {
    name: "Scripts",
    href: "/scripts",
    icon: ScrollText,
    section: "Production",
    optional: true,
  },
  calendar: {
    name: "Calendar",
    href: "/calendar",
    icon: Calendar,
    section: "Production",
    optional: false,
  },
  peoples: {
    name: "Peoples",
    href: "/staff",
    icon: Users,
    section: "Management",
    optional: false,
  },
  clients: {
    name: "Clients",
    href: "/clients",
    icon: Users,
    section: "Management",
    optional: false,
  },
  staff: {
    name: "Staff",
    href: "/staff",
    icon: User,
    section: "Management",
    optional: false,
  },
  billing: {
    name: "Billing",
    href: "/invoicing",
    icon: DollarSign,
    section: "Management",
    optional: true,
  },
  reports: {
    name: "Reports",
    href: "/analytics",
    icon: BarChart3,
    section: "Management",
    optional: true,
  },
  logs: {
    name: "Logs",
    href: "/logs",
    icon: History,
    section: "Management",
    optional: false,
  },
  attendance: {
    name: "Attendance",
    href: "/attendance",
    icon: UserCheck,
    section: "Management",
    optional: false,
  },
};

const DEFAULT_ORDER = {
  Production: ["dashboard", "assets", "scripts", "calendar"],
  Management: ["peoples", "attendance", "billing", "reports", "logs"],
};

interface SidebarCustomizationProps {
  userId: string;
}

interface SortableItemProps {
  id: string;
  name: string;
  icon: React.ComponentType<{ className?: string }>;
  isDragging?: boolean;
}

function SortableItem({ id, name, icon: Icon, isDragging }: SortableItemProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
  } = useSortable({ id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center gap-3 p-3 border rounded-lg bg-card ${
        isDragging ? "ring-2 ring-primary ring-offset-2" : ""
      }`}
    >
      <div
        {...attributes}
        {...listeners}
        className="cursor-grab active:cursor-grabbing p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800"
      >
        <GripVertical className="h-4 w-4 text-gray-400" />
      </div>
      <Icon className="h-4 w-4 text-muted-foreground" />
      <span className="flex-1">{name}</span>
    </div>
  );
}

export function SidebarCustomization({ userId }: SidebarCustomizationProps) {
  const [itemOrder, setItemOrder] = useState<Record<string, string[]>>(DEFAULT_ORDER);
  const [hiddenItems, setHiddenItems] = useState<string[]>([]);
  const [originalOrder, setOriginalOrder] = useState<Record<string, string[]>>(DEFAULT_ORDER);
  const [originalHidden, setOriginalHidden] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const preferencesFetchingRef = useRef<boolean>(false);
  const lastUserIdRef = useRef<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  useEffect(() => {
    if (!userId) {
      return;
    }

    // Reset if userId changed
    if (lastUserIdRef.current !== userId) {
      lastUserIdRef.current = userId;
      preferencesFetchingRef.current = false;
    }

    const fetchPreferences = async () => {
      // Skip if already fetching
      if (preferencesFetchingRef.current) {
        return;
      }

      preferencesFetchingRef.current = true;

      try {
        setIsLoading(true);
        const response = await fetch("/api/user/sidebar-preferences");
        const data = await response.json();

        if (data.success && data.data) {
          const rawMgmt = data.data.itemOrder?.Management || DEFAULT_ORDER.Management;
          const normalizedMgmt: string[] = [];
          let addedPeoples = false;
          for (const id of rawMgmt) {
            if (id === "clients" || id === "staff" || id === "peoples") {
              if (!addedPeoples) {
                normalizedMgmt.push("peoples");
                addedPeoples = true;
              }
            } else {
              normalizedMgmt.push(id);
            }
          }
          if (!addedPeoples) {
            normalizedMgmt.unshift("peoples");
          }

          const normalizedOrder = {
            ...(data.data.itemOrder || DEFAULT_ORDER),
            Management: normalizedMgmt,
          };

          setItemOrder(normalizedOrder);
          setHiddenItems(data.data.hiddenItems || []);
          setOriginalOrder(normalizedOrder);
          setOriginalHidden(data.data.hiddenItems || []);
        }
      } catch (error) {
        logger.error("Failed to fetch sidebar preferences:", error);
      } finally {
        setIsLoading(false);
        preferencesFetchingRef.current = false;
      }
    };

    // Only fetch if page is visible
    if (!document.hidden) {
      fetchPreferences();
    }

    // Handle page visibility changes
    const handleVisibilityChange = () => {
      if (!document.hidden && userId && !preferencesFetchingRef.current) {
        // Page became visible, fetch if not already fetched
        fetchPreferences();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      preferencesFetchingRef.current = false;
    };
  }, [userId]);

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;

    if (over && active.id !== over.id) {
      // Determine which section the item belongs to
      const itemId = active.id as string;
      const item = SIDEBAR_ITEMS[itemId as keyof typeof SIDEBAR_ITEMS];
      if (!item) return;

      const section = item.section;
      const currentOrder = itemOrder[section] || [];
      const oldIndex = currentOrder.indexOf(itemId);
      const newIndex = currentOrder.indexOf(over.id as string);

      if (oldIndex !== -1 && newIndex !== -1) {
        const newOrder = arrayMove(currentOrder, oldIndex, newIndex);
        setItemOrder({
          ...itemOrder,
          [section]: newOrder,
        });
      }
    }

    setActiveId(null);
  };

  const handleDragCancel = () => {
    setActiveId(null);
  };

  const handleToggleHidden = (itemId: string) => {
    setHiddenItems((prev) =>
      prev.includes(itemId)
        ? prev.filter((id) => id !== itemId)
        : [...prev, itemId]
    );
  };

  const handleSave = async () => {
    try {
      setIsSaving(true);
      const response = await fetch("/api/user/sidebar-preferences", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          itemOrder,
          hiddenItems,
        }),
      });

      const data = await response.json();

      if (data.success) {
        toast.success("Sidebar preferences saved successfully");
        setOriginalOrder(itemOrder);
        setOriginalHidden(hiddenItems);
        // Dispatch custom event to refresh sidebar
        window.dispatchEvent(new CustomEvent("sidebar-preferences-updated"));
      } else {
        toast.error(data.error || "Failed to save preferences");
      }
    } catch (error) {
      logger.error("Failed to save sidebar preferences:", error);
      toast.error("Failed to save preferences. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    setItemOrder(originalOrder);
    setHiddenItems(originalHidden);
    toast.info("Changes cancelled");
  };

  const handleReset = async () => {
    try {
      setIsSaving(true);
      const response = await fetch("/api/user/sidebar-preferences", {
        method: "DELETE",
      });

      const data = await response.json();

      if (data.success) {
        setItemOrder(DEFAULT_ORDER);
        setHiddenItems([]);
        setOriginalOrder(DEFAULT_ORDER);
        setOriginalHidden([]);
        toast.success("Sidebar preferences reset to default");
        // Dispatch custom event to refresh sidebar
        window.dispatchEvent(new CustomEvent("sidebar-preferences-updated"));
      } else {
        toast.error(data.error || "Failed to reset preferences");
      }
    } catch (error) {
      logger.error("Failed to reset sidebar preferences:", error);
      toast.error("Failed to reset preferences. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return <div>Loading...</div>;
  }

  const sections = ["Production", "Management"] as const;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Customize Sidebar</CardTitle>
          <CardDescription>
            Reorder items within sections and hide optional items
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            onDragCancel={handleDragCancel}
          >
            {sections.map((section) => {
              const sectionItems = (itemOrder[section] || []).map((itemId) => {
                const item = SIDEBAR_ITEMS[itemId as keyof typeof SIDEBAR_ITEMS];
                return item ? { id: itemId, ...item } : null;
              }).filter((item): item is NonNullable<typeof item> => item !== null);

              return (
                <div key={section} className="space-y-3">
                  <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
                    {section}
                  </h3>
                  <SortableContext
                    items={sectionItems.map((item) => item.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    <div className="space-y-2">
                      {sectionItems.map((item) => {
                        const Icon = item.icon;
                        const isHidden = hiddenItems.includes(item.id);
                        const isDragging = activeId === item.id;

                        return (
                          <div key={item.id} className="flex items-center gap-3">
                            <div className="flex-1">
                              <SortableItem
                                id={item.id}
                                name={item.name}
                                icon={Icon}
                                isDragging={isDragging}
                              />
                            </div>
                            {item.optional && (
                              <div className="flex items-center gap-2">
                                <Label htmlFor={`toggle-${item.id}`} className="text-sm">
                                  {isHidden ? "Hidden" : "Visible"}
                                </Label>
                                <Switch
                                  id={`toggle-${item.id}`}
                                  checked={!isHidden}
                                  onCheckedChange={() => handleToggleHidden(item.id)}
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </SortableContext>
                </div>
              );
            })}
            <DragOverlay>
              {activeId ? (
                <div className="p-3 border rounded-lg bg-card shadow-lg">
                  <div className="flex items-center gap-3">
                    <GripVertical className="h-4 w-4 text-gray-400" />
                    {(() => {
                      const item = SIDEBAR_ITEMS[activeId as keyof typeof SIDEBAR_ITEMS];
                      const Icon = item?.icon || Home;
                      return (
                        <>
                          <Icon className="h-4 w-4 text-muted-foreground" />
                          <span>{item?.name || activeId}</span>
                        </>
                      );
                    })()}
                  </div>
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>

          <div className="flex items-center justify-between pt-4 border-t">
            <Button
              variant="outline"
              onClick={handleReset}
              disabled={isSaving}
              className="flex items-center gap-2"
            >
              <RotateCcw className="h-4 w-4" />
              Reset to Default
            </Button>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                onClick={handleCancel}
                disabled={isSaving}
                className="flex items-center gap-2"
              >
                <X className="h-4 w-4" />
                Cancel
              </Button>
              <Button
                onClick={handleSave}
                disabled={isSaving}
                className="flex items-center gap-2"
              >
                <Save className="h-4 w-4" />
                {isSaving ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

