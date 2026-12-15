// shortcut: one fixed currency/locale; make it a workspace setting if teams outside Malaysia use this.
const currency = new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR" });
const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });
const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

export const formatCurrency = (value: number | null | undefined) => (value == null ? "—" : currency.format(value));
export const formatDateTime = (value: string | null | undefined) => (value ? dateTime.format(new Date(value)) : "—");
export const formatDate = (value: string | null | undefined) => (value ? date.format(new Date(value)) : "—");
