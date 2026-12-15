import { Link } from "@tanstack/react-router";
import { Mail, MapPin, Phone } from "lucide-react";
import { contact, nav } from "@/content/site";
import { BusinessGstInformation } from "./BusinessGstInformation";
import { Logo } from "./Navbar";
import { useSiteLanguage } from "@/lib/site-language";

export function Footer() {
  const { t, copy } = useSiteLanguage();
  return (
    <footer className="border-t border-border bg-background">
      <div className="container-x grid gap-9 py-10 sm:grid-cols-2 lg:grid-cols-12 lg:gap-8 lg:py-12">
        <div className="sm:col-span-2 lg:col-span-4">
          <Logo className="w-40" />
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted-foreground">
            {t("Corporate Mobility & Travel Solutions")}
          </p>
          <p className="mt-2 max-w-md text-xs leading-relaxed text-muted-foreground/75">
            {t("footer destinations")}
          </p>
        </div>

        <div className="lg:col-span-4">
          <p className="eyebrow mb-4">{t("Explore")}</p>
          <ul className="grid grid-cols-2 gap-x-5 gap-y-2.5 text-sm">
            {nav.map((n) => (
              <li key={n.to}>
                <Link to={n.to} className="text-foreground/70 transition-colors hover:text-primary">
                  {copy.nav[nav.indexOf(n)] ?? n.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-4">
          <p className="eyebrow mb-4">{t("Contact")}</p>
          <ul className="space-y-3 text-sm">
            <li className="text-foreground">
              <span className="font-medium">{contact.person}</span>
              <span className="ml-2 text-xs text-muted-foreground">{t(contact.role)}</span>
            </li>
            <li>
              <a
                href={contact.phoneHref}
                className="inline-flex items-center gap-2 text-foreground/75 transition-colors hover:text-primary"
              >
                <Phone className="size-3.5 text-primary" aria-hidden="true" />
                {contact.phoneDisplay}
              </a>
            </li>
            <li>
              <a
                href={`mailto:${contact.email}`}
                className="inline-flex items-center gap-2 text-foreground/75 transition-colors hover:text-primary"
              >
                <Mail className="size-3.5 text-primary" aria-hidden="true" />
                {contact.email}
              </a>
            </li>
            <li className="inline-flex items-center gap-2 text-xs text-muted-foreground">
              <MapPin className="size-3.5 text-primary" aria-hidden="true" />
              {t("45+ cities across India")}
            </li>
          </ul>
        </div>
      </div>
      <BusinessGstInformation />
      <div className="border-t border-border">
        <div className="container-x flex flex-col justify-between gap-2 py-4 text-xs text-muted-foreground sm:flex-row">
          <p>
            © {new Date().getFullYear()} DC Cabs. {t("All rights reserved.")}
          </p>
          <p>{contact.website}</p>
        </div>
      </div>
    </footer>
  );
}

export function WhatsAppFab() {
  const { t } = useSiteLanguage();
  return (
    <a
      href={contact.whatsappHref}
      target="_blank"
      rel="noreferrer"
      aria-label={t("Chat with DC Cabs on WhatsApp")}
      className="fixed bottom-4 right-4 z-40 grid size-12 place-items-center rounded-full bg-whatsapp text-foreground shadow-2xl transition-transform duration-300 hover:scale-105 sm:bottom-5 sm:right-5 sm:size-14"
    >
      <svg viewBox="0 0 24 24" className="size-6 fill-current sm:size-7" aria-hidden>
        <path d="M17.47 14.38c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.67.15-.2.3-.77.96-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.25-.46-2.38-1.47-.88-.79-1.47-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.6-.92-2.2-.24-.58-.49-.5-.67-.5h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48 0 1.47 1.07 2.88 1.21 3.08.15.2 2.1 3.2 5.08 4.49.71.3 1.27.49 1.7.63.72.23 1.37.2 1.88.12.57-.09 1.75-.72 2-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35M12.05 21.5h-.01a9.4 9.4 0 0 1-4.8-1.31l-.34-.2-3.56.93.95-3.47-.22-.36a9.4 9.4 0 0 1-1.44-5.01c0-5.2 4.23-9.43 9.43-9.43a9.37 9.37 0 0 1 9.43 9.44c0 5.2-4.24 9.42-9.44 9.42m8.02-17.44A11.27 11.27 0 0 0 12.05.75C5.8.75.72 5.83.72 12.08c0 2 .52 3.95 1.52 5.66L.62 23.25l5.65-1.48a11.3 11.3 0 0 0 5.78 1.47c6.25 0 11.33-5.08 11.33-11.33 0-3.03-1.18-5.87-3.32-8.01" />
      </svg>
    </a>
  );
}
