import Image from "next/image";
import { Lightbulb } from "lucide-react";

interface Props {
  title: string;
  description: string;
  /** Right of the title: a status control, a count, etc. */
  headerAside?: React.ReactNode;
  image: { src: string; alt: string };
  tips: string[];
  children: React.ReactNode;
  /** Right-aligned action buttons (Previous / Next). */
  footer: React.ReactNode;
}

/**
 * One wizard step, laid out like an AWS console wizard: a full-width container
 * (header, body, action footer) with a side panel for the illustration and tips.
 * The side panel drops below the container on screens narrower than xl.
 */
export function StepLayout({ title, description, headerAside, image, tips, children, footer }: Props) {
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      <section className="min-w-0 overflow-hidden rounded-xl border bg-card shadow-sm">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold leading-tight">{title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          </div>
          {headerAside}
        </header>

        <div className="space-y-6 px-5 py-6 sm:px-6">{children}</div>

        <footer className="flex flex-wrap items-center justify-end gap-3 border-t bg-muted/30 px-5 py-4 sm:px-6">
          {footer}
        </footer>
      </section>

      <aside className="space-y-4 xl:sticky xl:top-4">
        <div className="tf-rise overflow-hidden rounded-xl border bg-card" style={{ ["--i" as string]: 1 }}>
          <Image
            src={image.src}
            alt={image.alt}
            width={1169}
            height={658}
            sizes="(min-width: 1280px) 360px, 100vw"
            className="h-auto w-full"
          />
        </div>

        <div className="tf-rise rounded-xl border bg-card p-5" style={{ ["--i" as string]: 2 }}>
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Lightbulb className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            Good to know
          </h3>
          <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
            {tips.map((tip) => (
              <li key={tip} className="flex gap-2">
                <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-muted-foreground/60" aria-hidden="true" />
                <span>{tip}</span>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
