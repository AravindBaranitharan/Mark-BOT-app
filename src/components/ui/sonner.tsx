"use client"

import { useTheme } from "next-themes"
import { Toaster as Sonner, ToasterProps } from "sonner"

const Toaster = ({ ...props }: ToasterProps) => {
  let resolvedTheme: string = "light";
  try {
    const { theme } = useTheme();
    if (theme) resolvedTheme = theme;
  } catch {
    // next-themes provider may not be mounted
  }

  return (
    <Sonner
      theme={resolvedTheme as ToasterProps["theme"]}
      className="toaster group"
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--info-bg": "var(--popover)",
          "--info-text": "var(--popover-foreground)",
          "--info-border": "var(--border)",
        } as React.CSSProperties
      }
      toastOptions={{
        className: "!text-foreground",
        style: {
          color: "hsl(var(--foreground))",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
