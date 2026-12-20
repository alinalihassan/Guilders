import type { Account } from "@guilders/api/types";
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, CircleCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { AccountFields, useNewAccount } from "@/components/accounts/account-fields";
import { CurrencySelect } from "@/components/common/currency-select";
import { StatementImport } from "@/components/transactions/statement-import";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { countryCodeToFlag } from "@/lib/country-flag";
import { useAddAccount, useUpdateAccount } from "@/lib/queries/useAccounts";
import { useCountries } from "@/lib/queries/useCountries";
import { useGeo } from "@/lib/queries/useGeo";
import { useReviewCount } from "@/lib/queries/useInsights";
import { useUpdateUserSettings, useUser } from "@/lib/queries/useUser";
import { getSession } from "@/lib/session.functions";
import { cn, plural } from "@/lib/utils";

export const Route = createFileRoute("/(pages)/(auth-flows)/onboarding/")({
  head: () => ({ meta: [{ title: "Set up · Guilders" }] }),
  beforeLoad: async () => {
    // Only for the first page. After signing up there is a session, and the API checks it.
    if (typeof document !== "undefined") return;
    if (!(await getSession())) throw redirect({ to: "/login" });
  },
  component: OnboardingPage,
});

type Step = "you" | "account" | "import" | "done";
const STEPS: Step[] = ["you", "account", "import"];

function OnboardingPage() {
  const [step, setStep] = useState<Step>("you");
  const [account, setAccount] = useState<Account | null>(null);
  const { mutate: updateAccount, isPending: isUpdating } = useUpdateAccount();
  const [imported, setImported] = useState(0);
  const navigate = useNavigate();
  const goHome = () => navigate({ to: "/" });
  const position = STEPS.indexOf(step);

  return (
    <div className="flex min-h-dvh w-full flex-col items-center px-4 py-10 sm:py-16">
      <img src="/assets/logo/logo.svg" alt="Guilders" width={40} height={40} />
      {position >= 0 && (
        <div
          role="progressbar"
          aria-label="Setup"
          aria-valuemin={1}
          aria-valuemax={STEPS.length}
          aria-valuenow={position + 1}
          className="mt-8 flex w-40 gap-1.5"
        >
          {STEPS.map((item, index) => (
            <span
              key={item}
              className={cn(
                "h-1 flex-1 rounded-full",
                index <= position ? "bg-primary" : "bg-border",
              )}
            />
          ))}
        </div>
      )}
      <div className="mt-8 w-full max-w-xl">
        {step === "you" && <AboutYou onNext={() => setStep("account")} />}
        {step === "account" && (
          <FirstAccount
            onBack={() => setStep("you")}
            onSkip={goHome}
            onNext={(created) => {
              setAccount(created);
              const takesStatements =
                created.subtype === "depository" || created.subtype === "creditcard";
              setStep(takesStatements ? "import" : "done");
            }}
          />
        )}
        {step === "import" && account && (
          <>
            <StepTitle
              title={`Import your ${account.name} statement`}
              text="A few months is enough to find your bills and subscriptions. Longer is better."
            />
            <StatementImport
              accountId={account.id}
              currency={account.currency}
              isChangingCurrency={isUpdating}
              onUseCurrency={(currency) =>
                updateAccount({ id: account.id, account: { currency } }, { onSuccess: setAccount })
              }
              onDone={(result) => {
                setImported(result.imported);
                setStep("done");
              }}
            />
            <Button variant="ghost" className="mt-4 w-full" onClick={() => setStep("done")}>
              Skip, I'll do this later
            </Button>
          </>
        )}
        {step === "done" && <Done imported={imported} onHome={goHome} />}
      </div>
    </div>
  );
}

function StepTitle({ title, text }: { title: string; text: string }) {
  return (
    <div className="mb-8 text-center">
      <h1 className="text-2xl font-semibold tracking-tight text-balance">{title}</h1>
      <p className="text-muted-foreground mt-2 text-balance">{text}</p>
    </div>
  );
}

const EURO_COUNTRIES = "AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK".split(" ");
const COUNTRY_CURRENCY: Record<string, string> = {
  US: "USD",
  GB: "GBP",
  CH: "CHF",
  RO: "RON",
  PL: "PLN",
  SE: "SEK",
  NO: "NOK",
  DK: "DKK",
  CZ: "CZK",
  HU: "HUF",
  CA: "CAD",
  AU: "AUD",
  NZ: "NZD",
  JP: "JPY",
  IN: "INR",
};

function currencyOf(country: string | undefined): string | undefined {
  if (!country) return undefined;
  return EURO_COUNTRIES.includes(country) ? "EUR" : COUNTRY_CURRENCY[country];
}

function AboutYou({ onNext }: { onNext: () => void }) {
  const { data: user } = useUser();
  const { data: geo } = useGeo();
  const { data: countries } = useCountries();
  const { mutate: save, isPending, isError } = useUpdateUserSettings();
  const [chosenCountry, setCountry] = useState<string>();
  const [chosenCurrency, setCurrency] = useState<string>();
  const country = chosenCountry ?? user?.country ?? geo?.country ?? "";
  const currency = chosenCurrency ?? currencyOf(country) ?? user?.currency ?? "EUR";

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save({ currency, ...(country ? { country } : {}) }, { onSuccess: onNext });
      }}
    >
      <StepTitle
        title="Welcome to Guilders"
        text="Two quick questions, then your first account. It takes about two minutes."
      />
      <div className="mx-auto grid max-w-sm gap-5">
        <div className="grid gap-2">
          <Label htmlFor="country">Where do you live?</Label>
          <Select value={country || undefined} onValueChange={setCountry}>
            <SelectTrigger id="country">
              <SelectValue placeholder="Select country" />
            </SelectTrigger>
            <SelectContent>
              {(countries ?? [])
                .toSorted((a, b) => a.name.localeCompare(b.name))
                .map((item) => (
                  <SelectItem key={item.code} value={item.code}>
                    {countryCodeToFlag(item.code)} {item.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="currency">Which currency should totals be in?</Label>
          <CurrencySelect id="currency" showName value={currency} onChange={setCurrency} />
          <p className="text-muted-foreground text-sm">
            Accounts can each have their own. You can change this later.
          </p>
        </div>
        {isError && (
          <p role="alert" className="text-destructive text-sm">
            That wasn't saved. Try again.
          </p>
        )}
        <Button type="submit" pending={isPending}>
          {isPending ? "Saving…" : "Continue"}
        </Button>
      </div>
    </form>
  );
}

function FirstAccount({
  onBack,
  onSkip,
  onNext,
}: {
  onBack: () => void;
  onSkip: () => void;
  onNext: (account: Account) => void;
}) {
  const { data: user } = useUser();
  const { mutate: addAccount, isPending } = useAddAccount();
  const form = useNewAccount(user?.currency ?? "EUR", user?.country);

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const account = form.submit();
        if (!account) return;
        addAccount(account, {
          onSuccess: (added) => {
            // The next step already says it worked.
            toast.dismiss();
            onNext(added);
          },
        });
      }}
    >
      <StepTitle
        title="Add your first account"
        text="Start with the one you use every day. You can add the rest later."
      />
      <AccountFields form={form} />
      <p className="text-muted-foreground mt-6 text-center text-sm text-balance">
        European bank or Trading 212?{" "}
        <Link
          to="/settings/connections"
          className="text-primary focus-visible:ring-ring rounded font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2"
        >
          Connect it for free
        </Link>{" "}
        and it stays up to date by itself.
      </p>
      <div className="mt-8 flex items-center gap-2">
        <Button type="button" variant="ghost" disabled={isPending} onClick={onBack}>
          <ArrowLeft />
          Back
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="ml-auto"
          disabled={isPending}
          onClick={onSkip}
        >
          Skip setup
        </Button>
        <Button type="submit" pending={isPending}>
          {isPending ? "Adding…" : "Continue"}
        </Button>
      </div>
    </form>
  );
}

function Done({ imported, onHome }: { imported: number; onHome: () => void }) {
  const { data: reviewCount = 0 } = useReviewCount();
  const navigate = useNavigate();
  const sorted = Math.max(0, imported - reviewCount);

  const isIn = `${plural(imported, "transaction")} ${imported === 1 ? "is" : "are"} in`;

  return (
    <div className="text-center">
      <CircleCheck className="text-positive mx-auto mb-5 size-10" strokeWidth={1.5} />
      <StepTitle
        title="You're set up"
        text={
          imported > 0
            ? reviewCount === 0
              ? `${isIn}, ${imported === 1 ? "with" : "each with"} a category.`
              : sorted === 0
                ? `${isIn}.`
                : `${isIn}, and ${sorted.toLocaleString()} already ${sorted === 1 ? "has" : "have"} a category.`
            : "Add more accounts or import a statement whenever you like."
        }
      />
      <div className="flex justify-center gap-2">
        {imported > 0 && reviewCount > 0 && (
          <Button
            variant="outline"
            onClick={() => navigate({ to: "/transactions", search: { review: true } })}
          >
            Sort the other {reviewCount.toLocaleString()}
          </Button>
        )}
        <Button onClick={onHome}>Go to your overview</Button>
      </div>
    </div>
  );
}
