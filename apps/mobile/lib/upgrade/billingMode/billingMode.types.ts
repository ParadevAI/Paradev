/** Web opens billing links. Android can name the host on Free and link on paid plans. iOS offers neither. */
export type BillingMode = "link" | "text" | "none";

export type ResolveBillingMode = () => Promise<BillingMode>;
