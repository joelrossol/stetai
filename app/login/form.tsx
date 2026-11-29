"use client";

import { useActionState } from "react";
import { signIn } from "./actions";

export function LoginForm({ next }: { next: string }) {
  const [error, action, pending] = useActionState(signIn, null);
  return (
    <form action={action}>
      <input type="hidden" name="next" value={next} />
      <label>
        Password
        <input type="password" name="password" autoComplete="current-password" autoFocus required />
      </label>
      {error && (
        <p className="bad" role="alert">
          {error}
        </p>
      )}
      <button className="pill primary" disabled={pending}>
        {pending ? "Signing in" : "Sign in"}
      </button>
    </form>
  );
}
