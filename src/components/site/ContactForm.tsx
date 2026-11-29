import { useState, type FormEvent, type ReactNode } from "react";
import { z } from "zod";
import { contact, requirementTypes, whatsappWith } from "@/content/site";
import { cn } from "@/lib/utils";
import { btn } from "./ui";
import { useSiteLanguage } from "@/lib/site-language";

const schema = z.object({
  name: z.string().trim().min(1, "Please enter your name").max(100, "Name is too long"),
  company: z.string().trim().max(120, "Company name is too long").optional(),
  email: z.string().trim().email("Please enter a valid email").max(255, "Email address is too long"),
  phone: z.string().trim().min(6, "Please enter a phone number").max(25, "Phone number is too long"),
  type: z.string().min(1, "Please choose a requirement"),
  route: z.string().trim().max(200, "Route details are too long").optional(),
  date: z.string().max(20, "Travel date is too long").optional(),
  travelers: z.string().max(6, "Traveler count is too long").optional(),
  message: z.string().trim().max(1500, "Message is too long").optional(),
});

const field =
  "w-full border-0 border-b border-hairline bg-transparent px-0 py-3 text-base text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none focus:ring-0";

function F({
  label,
  error,
  children,
  className,
}: {
  label: string;
  error?: string | undefined;
  children: ReactNode;
  className?: string | undefined;
}) {
  return (
    <label className={cn("block", className)}>
      <span className="eyebrow">{label}</span>
      {children}
      {error && <span className="mt-2 block text-sm text-destructive">{error}</span>}
    </label>
  );
}

export function ContactForm({
  defaultType = "",
  defaultRoute = "",
  defaultDate = "",
  defaultTravelers = "",
  defaultMessage = "",
}: {
  defaultType?: string;
  defaultRoute?: string;
  defaultDate?: string;
  defaultTravelers?: string;
  defaultMessage?: string;
}) {
  const { t } = useSiteLanguage();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sent, setSent] = useState<string | null>(null);

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const r = schema.safeParse(data);
    if (!r.success) {
      const errs: Record<string, string> = {};
      r.error.issues.forEach((i) => (errs[String(i.path[0])] = t(i.message)));
      setErrors(errs);
      return;
    }
    setErrors({});
    const v = r.data;
    const text = [
      `New enquiry — DC Cabs`,
      `Name: ${v.name}`,
      v.company && `Company: ${v.company}`,
      `Email: ${v.email}`,
      `Phone: ${v.phone}`,
      `Requirement: ${v.type}`,
      v.route && `Pickup / Destination: ${v.route}`,
      v.date && `Travel date: ${v.date}`,
      v.travelers && `Travelers: ${v.travelers}`,
      v.message && `Message: ${v.message}`,
    ]
      .filter(Boolean)
      .join("\n");
    setSent(text);
    window.open(whatsappWith(text), "_blank", "noopener");
  };

  if (sent) {
    return (
      <div className="border border-hairline p-8 md:p-12">
        <p className="eyebrow text-primary-tint">{t("Message prepared")}</p>
        <h3 className="font-display mt-4 text-4xl font-bold uppercase">{t("Ready to send.")}</h3>
        <p className="mt-4 max-w-md text-muted-foreground">
          {t("Your message is ready but has not been sent. If WhatsApp did not open, use the button below to open it; you can also send the same details by email.")}
        </p>
        <div className="mt-8 flex flex-wrap gap-4">
          <a href={whatsappWith(sent)} target="_blank" rel="noreferrer" className={btn.primary}>
            {t("Open WhatsApp again")}
          </a>
          <a
            href={`mailto:${contact.email}?subject=${encodeURIComponent("Enquiry — DC Cabs")}&body=${encodeURIComponent(sent)}`}
            className={btn.outline}
          >
            {t("Send by email")}
          </a>
        </div>
        <button
          type="button"
          onClick={() => setSent(null)}
          className="mt-8 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
        >
          {t("Start a new enquiry")}
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-x-8 gap-y-8 sm:grid-cols-2">
      <F error={errors["name"]} label={t("Name *")}>
        <input name="name" autoComplete="name" className={field} placeholder={t("Your full name")} />
      </F>
      <F error={errors["company"]} label={t("Company")}>
        <input
          name="company"
          autoComplete="organization"
          className={field}
          placeholder={t("Company / agency")}
        />
      </F>
      <F error={errors["email"]} label={t("Email *")}>
        <input
          name="email"
          type="email"
          autoComplete="email"
          className={field}
          placeholder={t("Email address example")}
        />
      </F>
      <F error={errors["phone"]} label={t("Phone *")}>
        <input
          name="phone"
          type="tel"
          autoComplete="tel"
          className={field}
          placeholder={t("Phone country code hint")}
        />
      </F>
      <F error={errors["type"]} label={t("Requirement type *")} className="sm:col-span-2">
        <select
          name="type"
          defaultValue={requirementTypes.includes(defaultType) ? defaultType : ""}
          className={cn(field, "bg-background")}
        >
          <option value="" disabled>
            {t("Select a requirement")}
          </option>
          {requirementTypes.map((requirement) => (
            <option key={requirement} value={requirement}>
              {t(requirement)}
            </option>
          ))}
        </select>
      </F>
      <F error={errors["route"]} label={t("Pickup / Destination")} className="sm:col-span-2">
        <input
          name="route"
          defaultValue={defaultRoute}
          className={field}
          placeholder={t("e.g. Delhi airport → Agra → Jaipur, or Dubai")}
        />
      </F>
      <F error={errors["date"]} label={t("Travel date")}>
        <input
          name="date"
          defaultValue={defaultDate}
          type="date"
          className={cn(field, "[color-scheme:dark]")}
        />
      </F>
      <F error={errors["travelers"]} label={t("Number of travelers")}>
        <input
          name="travelers"
          defaultValue={defaultTravelers}
          type="number"
          min={1}
          inputMode="numeric"
          className={field}
          placeholder={t("e.g. 12")}
        />
      </F>
      <F error={errors["message"]} label={t("Message")} className="sm:col-span-2">
        <textarea
          name="message"
          defaultValue={defaultMessage}
          rows={4}
          className={cn(field, "resize-none")}
          placeholder={t("Tell us about the journey, guests and any special requirements")}
        />
      </F>
      <div className="sm:col-span-2">
        <button type="submit" className={cn(btn.primary, "w-full sm:w-auto")}>
          {t("Send enquiry")}
        </button>
        <p className="mt-4 text-xs text-muted-foreground">
          {t("Your enquiry opens in WhatsApp, addressed to our operations & sales team.")}
        </p>
      </div>
    </form>
  );
}
