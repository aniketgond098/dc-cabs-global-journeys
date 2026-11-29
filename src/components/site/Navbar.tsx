import { Link, useRouterState } from "@tanstack/react-router";
import { ChevronDown, Languages, Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import logo from "@/assets/dc-cabs-logo.png";
import { homeLanguages, type HomeLanguage } from "@/content/home-language";
import { contact, nav } from "@/content/site";
import { cn } from "@/lib/utils";
import { btn } from "./ui";
import { useSiteLanguage } from "@/lib/site-language";

export function Logo({ className }: { className?: string }) {
  return (
    <img
      src={logo}
      alt="DC Cabs"
      width={402}
      height={132}
      className={cn("h-auto w-full", className)}
    />
  );
}

export function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { language, setLanguage, copy, t } = useSiteLanguage();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
  }, [open]);

  const languagePicker = (compact = false) => (
    <label className={cn("relative flex items-center", compact ? "w-full" : "")}>
      <Languages
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute start-3 z-10 size-4 text-primary",
          compact ? "start-4" : "",
        )}
      />
      <span className="sr-only">{copy.languageLabel}</span>
      <select
        aria-label={copy.languageLabel}
        value={language}
        onChange={(event) => setLanguage(event.target.value as HomeLanguage)}
        className={cn(
          "h-10 appearance-none rounded-full border border-primary/25 bg-background/80 ps-9 pe-8 text-xs font-semibold text-foreground shadow-lg shadow-black/20 backdrop-blur-xl transition hover:border-primary/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary",
          compact ? "h-12 w-full rounded-lg ps-12 pe-10 text-sm" : "w-[8.5rem]",
        )}
      >
        {Object.entries(homeLanguages).map(([code, option]) => (
          <option key={code} value={code}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className={cn("pointer-events-none absolute end-3 size-3.5 text-muted-foreground", compact ? "end-4" : "end-2.5")}
      />
    </label>
  );

  return (
    <>
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 transition-all duration-500",
        open ? "border-b border-border bg-background" : scrolled ? "border-b border-border bg-background/85 backdrop-blur-xl" : "bg-transparent",
      )}
    >
      <div className={cn("container-x flex items-center justify-between transition-all duration-500", scrolled ? "h-16" : "h-24")}>
        <Link to="/" aria-label={t("DC Cabs home")} className={cn("block transition-all duration-500", scrolled ? "w-32" : "w-40 md:w-44")}>
          <Logo />
        </Link>

        <nav className="hidden items-center gap-4 2xl:gap-7 xl:flex" aria-label={t("Main navigation")}>
          {nav.map((n, index) => (
            <Link
              key={n.to}
              to={n.to}
              activeOptions={{ exact: n.to === "/" }}
              className="relative text-[0.8rem] font-medium text-foreground/70 transition-colors hover:text-foreground data-[status=active]:text-foreground"
              activeProps={{ "data-status": "active" } as never}
            >
              {copy.nav[index] ?? n.label}
            </Link>
          ))}
          <div className="shrink-0">{languagePicker()}</div>
        </nav>

        <div className="flex items-center gap-2 sm:gap-3">
          <Link to="/contact" search={{ type: "B2B / DMC Partnership" } as never} className={cn(btn.primary, "hidden min-h-10 sm:inline-flex")}>
            {copy.partnerWithUs}
          </Link>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-label={t(open ? "Close menu" : "Open menu")}
            aria-expanded={open}
            className="grid size-11 place-items-center border border-hairline xl:hidden"
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>

    </header>
      <div
        className={cn(
          "fixed inset-x-0 bottom-0 z-[45] top-16 bg-background transition-all duration-500 xl:hidden",
          scrolled ? "top-16" : "top-24",
          open ? "visible opacity-100" : "invisible opacity-0",
        )}
      >
        <nav className="container-x flex h-full flex-col justify-between gap-10 overflow-y-auto py-8" aria-label={t("Mobile navigation")}>
          <ul className="space-y-1">
            {nav.map((n, i) => (
              <li key={n.to} className={cn("transition-all duration-500", open ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0")} style={{ transitionDelay: `${i * 40}ms` }}>
                <Link to={n.to} className="font-display block py-2.5 text-3xl !leading-tight sm:text-4xl font-bold uppercase text-foreground/80 hover:text-primary">
                  {copy.nav[i] ?? n.label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="flex flex-col gap-3">
            {languagePicker(true)}
            <Link to="/contact" search={{ type: "B2B / DMC Partnership" } as never} className={btn.primary}>{copy.partnerWithUs}</Link>
            <a href={contact.whatsappHref} target="_blank" rel="noreferrer" className={btn.outline}>{copy.chatOnWhatsApp}</a>
          </div>
        </nav>
      </div>
    </>
  );
}
