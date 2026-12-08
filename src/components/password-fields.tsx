import { Field, Input } from "./ui/form";

export function PasswordFields({ name = "password" }: { name?: string }) {
  return (
    <>
      <Field name={name} label="Yeni şifre" required hint="En az 10 karakter; harf ve rakam içermeli.">
        <Input name={name} type="password" autoComplete="new-password" required minLength={10} />
      </Field>
      <Field name="confirm" label="Yeni şifre (tekrar)" required>
        <Input name="confirm" type="password" autoComplete="new-password" required />
      </Field>
    </>
  );
}
