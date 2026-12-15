"use client";

import { useActionState } from "react";
import { signIn, signUp, type AuthState } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

function FormStatus({ state }: { state: AuthState }) {
  if (state.error)
    return (
      <p role="alert" className="text-sm text-destructive">
        {state.error}
      </p>
    );
  if (state.message)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {state.message}
      </p>
    );
  return null;
}

function Field({ id, name, label, ...props }: React.ComponentProps<typeof Input> & { id: string; name: string; label: string }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {/* text-base (16px) stops iOS from zooming into the field on focus */}
      <Input id={id} name={name} required className="h-10 text-base" {...props} />
    </div>
  );
}

export function LoginForm({ next }: { next?: string }) {
  const [signInState, signInAction, signingIn] = useActionState(signIn, {});
  const [signUpState, signUpAction, signingUp] = useActionState(signUp, {});

  return (
    <Tabs defaultValue="sign-in">
      <TabsList className="w-full">
        <TabsTrigger value="sign-in">Sign in</TabsTrigger>
        <TabsTrigger value="sign-up">Sign up</TabsTrigger>
      </TabsList>

      <TabsContent value="sign-in">
        <form action={signInAction} className="grid gap-4 pt-2">
          <input type="hidden" name="next" value={next ?? ""} />
          <Field id="signin-email" name="email" label="Email" type="email" autoComplete="email" />
          <Field id="signin-password" name="password" label="Password" type="password" autoComplete="current-password" />
          <FormStatus state={signInState} />
          <Button type="submit" size="lg" disabled={signingIn}>
            {signingIn ? "Signing in…" : "Sign in"}
          </Button>
        </form>
      </TabsContent>

      <TabsContent value="sign-up">
        <form action={signUpAction} className="grid gap-4 pt-2">
          <Field id="signup-name" name="full_name" label="Full name" autoComplete="name" />
          <Field id="signup-email" name="email" label="Email" type="email" autoComplete="email" />
          <Field id="signup-password" name="password" label="Password" type="password" autoComplete="new-password" minLength={8} />
          <p className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">
            The first account in a new workspace becomes the <strong>Admin</strong>. Everyone who signs up after
            that joins as a <strong>Field Auditor</strong>; an Admin can change roles later.
          </p>
          <FormStatus state={signUpState} />
          <Button type="submit" size="lg" disabled={signingUp}>
            {signingUp ? "Creating account…" : "Create account"}
          </Button>
        </form>
      </TabsContent>
    </Tabs>
  );
}
