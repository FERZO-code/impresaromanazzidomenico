"use client";

import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import * as SeparatorPrimitive from "@radix-ui/react-separator";
import { ArrowLeft, Eye, EyeOff, LockKeyhole } from "lucide-react";
import { cn } from "@/lib/utils";

/* Accesso all'area riservata — base "login-3" (shadcn) adattata:
   un'unica password del titolare, inviata con un normale modulo a /api/login
   (funziona anche se il JavaScript non parte: la pagina HTML ha il suo modulo di riserva). */

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground shadow-xs hover:bg-primary/90",
        accent: "bg-accent text-accent-foreground shadow-xs hover:bg-accent/90",
        destructive: "bg-destructive text-white shadow-xs hover:bg-destructive/90",
        outline: "border bg-background shadow-xs hover:bg-secondary hover:text-secondary-foreground",
        secondary: "bg-secondary text-secondary-foreground shadow-xs hover:bg-secondary/80",
        ghost: "hover:bg-secondary hover:text-secondary-foreground",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-4 py-2 has-[>svg]:px-3",
        sm: "h-8 rounded-md gap-1.5 px-3 has-[>svg]:px-2.5",
        lg: "h-12 rounded-md px-6 has-[>svg]:px-4 text-base",
        icon: "size-9",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

interface ButtonProps extends React.ComponentProps<"button">, VariantProps<typeof buttonVariants> { asChild?: boolean }
const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild = false, ...props }, ref) => {
  const Comp = asChild ? Slot : "button";
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
});
Button.displayName = "Button";

const Card = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(({ className, ...props }, ref) => (
  <div ref={ref} data-slot="card" className={cn("bg-card text-card-foreground flex flex-col gap-6 rounded-xl border py-6 shadow-sm", className)} {...props} />
));
Card.displayName = "Card";

const CardContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(({ className, ...props }, ref) => (
  <div ref={ref} data-slot="card-content" className={cn("px-6", className)} {...props} />
));
CardContent.displayName = "CardContent";

const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, type, ...props }, ref) => (
  <input type={type} data-slot="input" ref={ref} {...props}
    className={cn(
      "placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground border-input flex h-9 w-full min-w-0 rounded-md border bg-transparent px-3 py-1 text-base shadow-xs transition-[color,box-shadow] outline-none disabled:cursor-not-allowed disabled:opacity-50",
      "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
      "aria-invalid:ring-destructive/20 aria-invalid:border-destructive",
      className,
    )} />
));
Input.displayName = "Input";

const Label = React.forwardRef<HTMLLabelElement, React.LabelHTMLAttributes<HTMLLabelElement>>(({ className, ...props }, ref) => (
  <label ref={ref} data-slot="label" className={cn("flex items-center gap-2 text-sm leading-none font-medium select-none", className)} {...props} />
));
Label.displayName = "Label";

const Separator = React.forwardRef<React.ElementRef<typeof SeparatorPrimitive.Root>, React.ComponentPropsWithoutRef<typeof SeparatorPrimitive.Root>>(
  ({ className, orientation = "horizontal", decorative = true, ...props }, ref) => (
    <SeparatorPrimitive.Root ref={ref} data-slot="separator-root" decorative={decorative} orientation={orientation}
      className={cn("bg-border shrink-0 data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-px", className)} {...props} />
  ),
);
Separator.displayName = SeparatorPrimitive.Root.displayName;

export interface LoginProps {
  logo: string;
  errore?: boolean;
  uscito?: boolean;
}

export default function Login06({ logo, errore = false, uscito = false }: LoginProps) {
  const [vedi, setVedi] = React.useState(false);
  const [invio, setInvio] = React.useState(false);
  /* il saluto dipende dall'ora del telefono: si calcola nel browser (il server è in un altro fuso) */
  const [saluto, setSaluto] = React.useState("Bentornato!");
  React.useEffect(() => {
    const ora = new Date().getHours();
    setSaluto(ora < 13 ? "Buongiorno!" : ora < 18 ? "Buon pomeriggio!" : "Buonasera!");
  }, []);

  return (
    <div className="rd-login flex items-center justify-center min-h-screen px-4 py-10">
      <Card className="w-full max-w-sm rounded-4xl px-6 py-10 pt-12 border-white/60 bg-card/80 backdrop-blur-xl shadow-[0_30px_80px_-24px_rgba(0,0,0,0.55)]">
        <CardContent className="px-0 sm:px-2">
          <div className="flex flex-col items-center space-y-8">
            <img src={logo} alt="Romanazzi Domenico" width={64} height={64} className="size-16 rounded-2xl shadow-lg" />

            <div className="space-y-2 text-center">
              <h1 className="text-3xl font-semibold tracking-tight text-foreground">{saluto}</h1>
              <p className="text-muted-foreground text-sm">Area riservata di <span className="text-foreground font-medium">Romanazzi Domenico</span></p>
            </div>

            <form className="w-full space-y-4" method="post" action="/api/login" onSubmit={() => setInvio(true)}>
              {errore && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive">Password sbagliata. Riprova.</p>}
              {uscito && !errore && <p role="status" className="rounded-xl bg-secondary px-4 py-3 text-sm text-secondary-foreground">Sei uscito dall'area riservata.</p>}

              <div className="space-y-2">
                <Label htmlFor="password" className="text-muted-foreground">Password</Label>
                <div className="relative">
                  <LockKeyhole aria-hidden="true" className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input id="password" name="password" type={vedi ? "text" : "password"} autoComplete="current-password" required autoFocus
                    placeholder="La tua password" aria-invalid={errore || undefined} className="h-12 w-full rounded-xl bg-background/70 pl-10 pr-12 text-base" />
                  <button type="button" onClick={() => setVedi(!vedi)} aria-label={vedi ? "Nascondi la password" : "Mostra la password"}
                    className="absolute right-1.5 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground hover:bg-secondary">
                    {vedi ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>

              <Button type="submit" variant="accent" className="w-full rounded-xl font-semibold" size="lg" disabled={invio}>
                {invio ? "Accesso in corso…" : "Entra"}
              </Button>

              <div className="flex items-center gap-4 py-2">
                <Separator className="flex-1" />
                <span className="text-sm text-muted-foreground">OPPURE</span>
                <Separator className="flex-1" />
              </div>

              <Button asChild variant="outline" className="w-full rounded-xl no-underline" size="lg">
                <a href="/"><ArrowLeft aria-hidden="true" />Torna al sito</a>
              </Button>
            </form>

            <p className="text-center text-xs w-11/12 text-muted-foreground">
              Accesso riservato al titolare. La sessione dura una giornata di lavoro; per uscire usa “Esci” dal menu.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
