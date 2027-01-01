import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { walletApi } from "../../services/walletApi";
import { getApiErrorMessage } from "../../utils/getApiErrorMessage";
import { formatPrice } from "../../utils/lunaCredits";
import { toCents } from "../../utils/wallet";

/** Amount → the fee and the final sum of the server → confirmation. One `clientId` per confirmed sum: a repeated click is one payout. */
export default function WithdrawForm({ currency, onDone, onCancel }) {
  const { t, i18n } = useTranslation();
  const [amount, setAmount] = useState("");
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const clientId = useRef("");
  const money = (priceCents) => formatPrice(i18n.language, { priceCents, currency });

  const run = async (action) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(getApiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const submit = (event) => {
    event.preventDefault();
    if (busy) return;
    if (quote) {
      void run(async () => {
        const { amountCents, feeCents } = quote;
        await walletApi.requestPayout({ clientId: clientId.current, amountCents, feeCents, currency });
        onDone();
      });
      return;
    }
    const amountCents = toCents(amount);
    if (!amountCents || amountCents < 0) {
      setError(t("walletPage.payout.invalid"));
      return;
    }
    void run(async () => {
      setQuote(await walletApi.payoutQuote({ amountCents, currency }));
      clientId.current = crypto.randomUUID();
    });
  };

  return (
    <form className="wallet-withdraw" onSubmit={submit}>
      <label className="wallet-field">
        <span>{t("walletPage.payout.amount")}, {currency}</span>
        <input
          inputMode="decimal"
          autoComplete="off"
          value={amount}
          onChange={(e) => {
            setAmount(e.target.value);
            setQuote(null);
          }}
        />
      </label>
      {quote ? (
        <dl className="wallet-withdraw__quote">
          <dt>{t("walletPage.payout.fee")}</dt>
          <dd>
            <bdi>{money(quote.feeCents)}</bdi>
          </dd>
          <dt>{t("walletPage.payout.net")}</dt>
          <dd>
            <bdi>{money(quote.netCents)}</bdi>
          </dd>
        </dl>
      ) : null}
      {error ? (
        <p className="wallet__error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="wallet__actions">
        <button type="submit" className="wallet__primaryBtn" disabled={busy}>
          {t(quote ? "walletPage.payout.confirm" : "walletPage.payout.check")}
        </button>
        <button type="button" className="wallet__secondaryBtn" onClick={onCancel}>
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}
