import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatPrice } from "../../utils/lunaCredits";
import { formatBucket } from "../../utils/wallet";

/**
 * Sales and net earnings of one period, one under the other on the same scale, so the earning is never read as a second
 * sale. The pointer shows one day; the table below has every number for the keyboard and screen readers.
 */
export default function WalletChart({ series, currency }) {
  const { t, i18n } = useTranslation();
  const [active, setActive] = useState(null);
  const { points } = series;
  const money = (cents) => formatPrice(i18n.language, { priceCents: cents, currency });
  const max = Math.max(0, ...points.map((p) => Math.max(p.salesCents, p.netCents)));

  if (!max) return <p className="wallet__text">{t("walletPage.chartEmpty")}</p>;
  const shown = points[active] ?? null;

  const bars = (field, label) => (
    <figure className={`wallet-chart wallet-chart--${field}`}>
      <figcaption className="wallet-chart__title">
        <span>{label}</span>
        {shown ? (
          <span className="wallet-chart__value">
            <strong>
              <bdi>{money(shown[`${field}Cents`])}</bdi>
            </strong>{" "}
            {formatBucket(i18n.language, shown.date)}
          </span>
        ) : null}
      </figcaption>
      <div className="wallet-chart__plot" onPointerLeave={() => setActive(null)}>
        <span className="wallet-chart__scale">{money(max)}</span>
        {points.map((p, i) => (
          <span
            key={p.date}
            className={`wallet-chart__slot${i === active ? " is-active" : ""}`}
            onPointerEnter={() => setActive(i)}
            onPointerDown={() => setActive(i)}
          >
            <span
              className="wallet-chart__bar"
              style={{ height: `${(Math.max(0, p[`${field}Cents`]) / max) * 100}%` }}
            />
          </span>
        ))}
      </div>
    </figure>
  );

  return (
    <div className="wallet-charts">
      {/* Time always runs from left to right, like the numbers. */}
      <div dir="ltr" aria-hidden="true">
        {bars("sales", t("walletPage.sales"))}
        {bars("net", t("walletPage.net"))}
        <div className="wallet-chart__axis">
          <span>{formatBucket(i18n.language, points[0].date)}</span>
          {points.length > 1 ? <span>{formatBucket(i18n.language, points.at(-1).date)}</span> : null}
        </div>
      </div>
      <details className="wallet-chart__table">
        <summary>{t("walletPage.chartTable")}</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">{t("walletPage.date")}</th>
              <th scope="col">{t("walletPage.sales")}</th>
              <th scope="col">{t("walletPage.net")}</th>
            </tr>
          </thead>
          <tbody>
            {points
              .filter((p) => p.salesCents || p.netCents || p.refundsCents)
              .map((p) => (
                <tr key={p.date}>
                  <th scope="row">{formatBucket(i18n.language, p.date)}</th>
                  <td>
                    <bdi>{money(p.salesCents)}</bdi>
                  </td>
                  <td>
                    <bdi>{money(p.netCents)}</bdi>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
