import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getSignedUrls } from "@/lib/storage";
import { toBS, toADDate, toADDateTime, toNepaliDigits } from "@/lib/nepaliDate";
import { amountInWords } from "@/lib/numberToWords";
import { fetchLatestFineRates, billFineRate, fineEquivalentNote, type FineRates } from "@/lib/fineEquivalent";
import { reconcile, gramsToTola, ratePerTola, isAdvanceRow } from "@/lib/format";

import logoAsset from "@/assets/logo.png";
import { openPrintPreview } from "@/components/PrintPreview";
import { recordPrintDiagnostic } from "@/lib/printDiagnostics";
import { footerRateDate } from "@/lib/billRateDate";


export const TOLA_IN_GRAMS = 11.664;

export type CompanyProfile = {
  group_name: string; name_en: string; name_np: string; address: string;
  pan_no: string; reg_no: string; phone1: string; phone2: string; phone3: string;
  email: string; facebook: string; logo_url: string | null; qr_url: string | null; terms_np: string;
};

const FALLBACK_PROFILE: CompanyProfile = {
  group_name: "", name_en: "JewelMaster", name_np: "", address: "Kathmandu, Nepal",
  pan_no: "", reg_no: "", phone1: "", phone2: "", phone3: "", email: "", facebook: "",
  logo_url: null, qr_url: null,
  terms_np: "यस बिल बमोजिमका सामानमा, बिलको पछाडि उल्लेख गरिएका नियम र सर्तहरु लागु हुनेछ।",
};

const PAYMENT_LABEL: Record<string, string> = {
  cash: "Cash", card: "Card", bank_transfer: "Bank Transfer", esewa: "eSewa",
  khalti: "Khalti", fonepay: "QR Scan / Fonepay", credit: "Credit",
  old_gold: "Old Metal", other: "Other",
};

const n2 = (v: number) => Number(v || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n3 = (v: number) => Number(v || 0).toLocaleString("en-IN", { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export function docRowMath(r: any) {
  const netWt = Number(r.weight ?? 0);
  const rate = Number(r.rate ?? 0);
  const wastageWt = r.wastage_type === "weight"
    ? Number(r.wastage_input ?? 0)
    : (rate > 0 ? Number(r.wastage_amount ?? 0) / rate : 0);
  const totalWt = netWt + wastageWt;
  const goldAmt = totalWt * rate;
  const stoneAmt = Number(r.stone_value ?? 0);
  const making = Number(r.making_charge ?? 0);
  const qty = Number(r.quantity ?? 1);
  const grossWt = Number(r.gross_weight ?? netWt + Number(r.stone_weight ?? 0));
  const stoneWt = Number(r.stone_weight ?? 0);
  const rowTotal = (goldAmt + stoneAmt + making) * qty;
  return { netWt, rate, wastageWt, totalWt, goldAmt, stoneAmt, making, qty, grossWt, stoneWt, rowTotal };
}

/** Opens a print preview for the element with the given DOM id. */
const DESC_INLINE_MAX = 60;

/** Waits until the bill's item photos/descriptions are fetched and images loaded (max ~6s). */
export async function waitForPrintReady(domId: string, timeoutMs = 6000) {
  const start = Date.now();
  const el = () => document.getElementById(domId);
  while (Date.now() - start < timeoutMs) {
    const flag = el()?.querySelector("[data-pd-ready]");
    if (!flag || flag.getAttribute("data-pd-ready") === "1") break;
    await new Promise((r) => setTimeout(r, 100));
  }
  const imgs = Array.from(el()?.querySelectorAll("img") ?? []);
  const left = Math.max(500, timeoutMs - (Date.now() - start));
  await Promise.race([
    Promise.all(imgs.map((im) => (im.complete ? null : new Promise((r) => { im.addEventListener("load", r, { once: true }); im.addEventListener("error", r, { once: true }); })))),
    new Promise((r) => setTimeout(r, left)),
  ]);
}

export async function printDocumentWhenReady(domId: string, title = "Document", fileName?: string) {
  await waitForPrintReady(domId);
  printDocument(domId, title, fileName);
}

export function printDocument(domId: string, title = "Document", fileName?: string) {
  const el = document.getElementById(domId);
  if (!el) return;
  // Drop photos that failed to load so they don't break the print/PDF.
  const clone = el.cloneNode(true) as HTMLElement;
  const diagnosticBill = el.dataset.printBill;
  const live = Array.from(el.querySelectorAll("img"));
  Array.from(clone.querySelectorAll("img")).forEach((im, i) => {
    const src = live[i];
    if (!im.getAttribute("src") || (src && src.complete && src.naturalWidth === 0)) {
      if (diagnosticBill) recordPrintDiagnostic(diagnosticBill, "image", `${im.alt || "Bill image"}: failed before preview`);
      im.remove();
    }
  });
  openPrintPreview({
    title,
    diagnosticBill,
    fileName: fileName ?? title,
    page: "a4-landscape",
    marginMm: 6,
    html: clone.innerHTML,
  });
}


export function useCompanyProfile() {
  const [profile, setProfile] = useState<CompanyProfile>(FALLBACK_PROFILE);
  useEffect(() => {
    supabase.from("company_profile").select("*").limit(1).maybeSingle().then(({ data }) => {
      if (data) setProfile({ ...FALLBACK_PROFILE, ...(data as any), _loaded: true } as any);
      else setProfile((p) => ({ ...p, _loaded: true } as any));
    }, () => setProfile((p) => ({ ...p, _loaded: true } as any)));
  }, []);
  return profile;
}

type Props = {
  kind: "invoice" | "estimate";
  doc: any;
  items: any[];
  payments?: any[];
  /** Advance left on the linked order for later batches (not applied to this bill). */
  keptOnOrder?: number;
  cashierName?: string;
  domId: string;
  /** Unposted bill: placeholder number and a DRAFT mark across the page. */
  draft?: boolean;
};

export function PrintDocument({ kind, doc, items, payments = [], keptOnOrder = 0, cashierName, domId, draft = false }: Props) {

  const profile = useCompanyProfile();
  const [logo, setLogo] = useState<string>(logoAsset);
  const [qr, setQr] = useState<string | null>(null);
  const [itemInfo, setItemInfo] = useState<Record<string, { photo?: string; description?: string }>>({});
  const [infoReady, setInfoReady] = useState(false);
  const [tolaRate, setTolaRate] = useState<number | null>(null);
  // Printing waits for the rate lines too, so a quick print never drops them.
  const [rateReady, setRateReady] = useState(false);
  const [fineReady, setFineReady] = useState(false);
  const [fineRates, setFineRates] = useState<FineRates>({});
  const [tradeMetal, setTradeMetal] = useState<string>("gold");


  useEffect(() => {
    (async () => {
      const paths = [profile.logo_url, profile.qr_url].filter(Boolean) as string[];
      if (!paths.length) return;
      const map = await getSignedUrls("product-images", paths);
      if (profile.logo_url && map[profile.logo_url]) setLogo(map[profile.logo_url]);
      if (profile.qr_url && map[profile.qr_url]) setQr(map[profile.qr_url]);
    })();
  }, [profile.logo_url, profile.qr_url]);

  const itemKey = items.map((i) => i.inventory_item_id ?? "").join(",");
  useEffect(() => {
    let alive = true;
    setInfoReady(false);
    (async () => {
      try {
        const ids = [...new Set(items.map((i) => i.inventory_item_id).filter(Boolean))] as string[];
        if (!ids.length) { if (alive) { setItemInfo({}); setInfoReady(true); } return; }
        const { data, error } = await supabase.from("inventory_items").select("id, image_urls, description").in("id", ids);
        if (error) throw error;
        const firstPath: Record<string, string> = {};
        (data ?? []).forEach((r: any) => { const p = (r.image_urls ?? []).find(Boolean); if (p) firstPath[r.id] = p; });
        const paths = Object.values(firstPath);
        let map = await getSignedUrls("product-images", paths);
        const missing = paths.filter((p) => !map[p]);
        if (missing.length) map = { ...map, ...(await getSignedUrls("product-images", missing)) };
        missing.filter((p) => !map[p]).forEach((p) => {
          const index = items.findIndex((r) => firstPath[r.inventory_item_id] === p);
          recordPrintDiagnostic(doc.invoice_number ?? domId, "image", `Item ${index + 1}: photo address unavailable`);
        });
        const info: Record<string, { photo?: string; description?: string }> = {};
        (data ?? []).forEach((r: any) => {
          const d = String(r.description ?? "").trim();
          info[r.id] = { photo: firstPath[r.id] ? map[firstPath[r.id]] : undefined, description: d || undefined };
        });
        if (alive) setItemInfo(info);
      } catch { if (alive) { setItemInfo({}); recordPrintDiagnostic(doc.invoice_number ?? domId, "image", "Could not retrieve item photos and descriptions"); } }
      finally { if (alive) setInfoReady(true); }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemKey]);
  const descNotes = items
    .map((r, i) => ({ sn: i + 1, d: r.inventory_item_id ? itemInfo[r.inventory_item_id]?.description : undefined }))
    .filter((x) => x.d && x.d.length > DESC_INLINE_MAX);

  // Footer gold rate follows the order date when the bill was priced at the order-date rate.
  const rateDate = footerRateDate(doc as any);
  useEffect(() => {
    let live = true;
    setRateReady(false);
    supabase.from("metal_rates").select("rate_per_gram, purity, effective_date")
      .eq("metal", "gold").lte("effective_date", rateDate)
      .order("effective_date", { ascending: false }).limit(12)
      .then(({ data }) => {
        if (!live) return;
        const fine = (data ?? []).find((r: any) => /24|fine/i.test(r.purity ?? ""));
        const row = fine ?? (data ?? [])[0];
        setTolaRate(row ? Number(row.rate_per_gram) * TOLA_IN_GRAMS : null);
        setRateReady(true);
      }, () => { if (live) setRateReady(true); });
    return () => { live = false; };
  }, [rateDate]);

  // Latest fine (pure) rate per metal, used for the trade-in equivalent weight.
  useEffect(() => { fetchLatestFineRates().then(setFineRates).finally(() => setFineReady(true)); }, []);

  // Which metal was traded in (the linked old metal/metal purchase); defaults to gold.
  useEffect(() => {
    if (kind !== "invoice" || !doc?.id) return;
    supabase.from("old_gold_purchases").select("metal, total_amount")
      .eq("linked_invoice_id", doc.id).order("total_amount", { ascending: false }).limit(1)
      .then(({ data }) => { if (data?.[0]?.metal) setTradeMetal(data[0].metal as string); });
  }, [kind, doc?.id]);

  const isInvoice = kind === "invoice";
  const cust = doc.customers;
  const docNo = draft ? "DRAFT — number given on posting" : isInvoice ? doc.invoice_number : doc.quote_number;
  const docDate = doc.issued_at ?? doc.created_at;

  const gross = items.reduce((s, r) => s + docRowMath(r).rowTotal, 0);
  const discount = Number(doc.discount ?? 0);
  const stones = Number(doc.stones_total ?? 0);
  const oldGold = Number(doc.old_gold_credit ?? 0);
  const afterDiscount = gross - discount;
  const sdRate = Number(doc.sd_tax_rate ?? 0);
  const sdTax = Number(doc.sd_tax ?? 0);
  const sdTaxable = Math.max(0, afterDiscount - stones - oldGold);
  const vat = Number(doc.vat_amount ?? 0);
  const netTotal = Number(doc.total ?? 0);
  // One shared reconciliation — identical figures on screen and on paper.
  const rec = reconcile({
    total: netTotal, oldGoldCredit: oldGold, vat, sdTax, roundOff: Number(doc.round_off ?? 0),
    balanceDue: doc.balance_due, keptOnOrder, payments: payments as any,
  });
  const { advanceApplied: advanceReceived, refundPaid, netPayable, modeRows, totalReceived, balanceDue } = rec;
  // Each advance on its own line with the date it was actually paid.
  const advanceRows = (payments as any[])
    .filter((p) => isAdvanceRow(p) && Number(p.amount ?? 0) > 0)
    .sort((a, b) => String(a.paid_at ?? "").localeCompare(String(b.paid_at ?? "")));




  // Full value of the metal brought in, including any part handed back as a refund.
  const oldMetalValue = rec.oldMetalValue;
  const oldGoldEq = oldGold > 0
    ? fineEquivalentNote(oldMetalValue, billFineRate(items, tradeMetal, fineRates), tradeMetal)
    : null;


  const bd = "1px solid #000";
  const cell: React.CSSProperties = { borderLeft: bd, borderRight: bd, padding: "4px 3px", verticalAlign: "top" };
  const th: React.CSSProperties = { border: bd, padding: "3px 2px", fontSize: "9px", lineHeight: 1.15 };
  const rr: React.CSSProperties = { ...cell, textAlign: "right" };
  const tot = (label: string, value: string, style: React.CSSProperties = {}) => (
    <div style={{ display: "table", width: "100%", tableLayout: "fixed", padding: "3px 8px", fontSize: "11px", boxSizing: "border-box", ...style }}>
      <span style={{ display: "table-cell" }}>{label}</span>
      <span style={{ display: "table-cell", textAlign: "right" }}>{value}</span>
    </div>
  );

  return (
    <div id={domId} data-print-bill={isInvoice ? doc.invoice_number ?? domId : undefined} style={{ display: "none" }}>
      <div style={{ fontFamily: "Arial, Helvetica, sans-serif", color: "#000", border: "1.5px solid #000", position: "relative" }}>
        {draft && (
          <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none", zIndex: 5 }}>
            <div style={{ transform: "rotate(-20deg)", fontSize: "64px", fontWeight: "bold", color: "rgba(200,0,0,0.13)", border: "6px solid rgba(200,0,0,0.13)", padding: "4px 24px", letterSpacing: "6px" }}>
              DRAFT / NOT POSTED
            </div>
          </div>
        )}

        {/* HEADER */}
        <div className="pd-keep" style={{ display: "flex", padding: "8px 10px", gap: "10px", alignItems: "flex-start" }}>
          <div style={{ width: "240px", fontSize: "11px", fontWeight: "bold", lineHeight: 2 }}>
            <div>
              PAN No:{" "}
              {(profile.pan_no || "").split("").map((c, i) => (
                <span key={i} style={{ display: "inline-block", border: bd, width: "15px", textAlign: "center", fontFamily: "monospace" }}>{c}</span>
              ))}
            </div>
            {profile.reg_no && <div>REG No: {profile.reg_no}</div>}
          </div>

          <div style={{ flex: 1, textAlign: "center" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "12px" }}>
              <img src={logo} alt="" style={{ height: "62px", objectFit: "contain" }} />
              <div>
                {profile.group_name && <div style={{ fontSize: "10px", fontWeight: "bold", letterSpacing: "1px" }}>{profile.group_name}</div>}
                <div style={{ fontSize: "19px", fontWeight: "bold" }}>{profile.name_en}</div>
                {profile.name_np && <div style={{ fontSize: "13px", fontWeight: "bold" }}>{profile.name_np}</div>}
                {profile.address && <div style={{ fontSize: "10px", fontWeight: "bold", marginTop: "2px" }}>{profile.address}</div>}
              </div>
            </div>
            <div style={{ fontSize: "12px", fontWeight: "bold", textDecoration: "underline", marginTop: "3px" }}>
              {isInvoice ? "Tax Invoice" : "Estimate"}
            </div>
          </div>

          <div style={{ display: "flex", gap: "8px", alignItems: "flex-start" }}>
            {qr && <img src={qr} alt="" style={{ width: "60px", height: "60px", objectFit: "contain" }} />}
            <div style={{ border: bd, fontSize: "10px", padding: "2px 6px", lineHeight: 1.85 }}>
              <div>☎ {[profile.phone1, profile.phone2, profile.phone3].filter(Boolean).join(", ") || "—"}</div>
              {profile.email && <div>✉ {profile.email}</div>}
              {profile.facebook && <div>● {profile.facebook}</div>}
            </div>
          </div>
        </div>

        {/* BILLING */}
        <div style={{ display: "flex", borderTop: "1.5px solid #000", fontSize: "11px" }}>
          <div style={{ width: "38%", padding: "5px 10px" }}>
            <div><b>Customer</b> : {cust?.full_name ?? (isInvoice ? "Walk-in" : "Prospect")}</div>
            <div><b>Address</b> &nbsp;&nbsp;: {[cust?.address, cust?.city].filter(Boolean).join(", ") || "—"}</div>
            <div><b>Contact No</b> : {cust?.phone ?? "—"}</div>
          </div>
          <div style={{ width: "30%", padding: "5px 10px" }}>
            <div><b>Pan No.</b> &nbsp;&nbsp;: {cust?.id_doc_number ?? "n/a"}</div>
            <div><b>Order Date</b> : {(doc as any).order_date ? `${(doc as any).order_date} (${toBS((doc as any).order_date)})` : "—"}</div>
            <div><b>Tran. Date</b> : {toADDate(docDate)} ({toBS(docDate)})</div>
          </div>
          <div style={{ flex: 1, padding: "5px 10px" }}>
            <div><b>{isInvoice ? "Invoice No" : "Estimate No"}</b> : {docNo}</div>
            <div><b>{isInvoice ? "Invoice Date" : "Estimate Date"}</b> : {toADDateTime(docDate)}</div>
            <div><b>Bill Miti</b> &nbsp;&nbsp;&nbsp;: {toBS(docDate)}</div>
          </div>
        </div>

        {/* ITEMS */}
        <table className="pd-items" style={{ width: "100%", borderCollapse: "collapse", fontSize: "10px", borderTop: "1.5px solid #000" }}>
          <thead>
            <tr>
              <th style={{ ...th, width: "26px" }}>SN</th>
              <th style={{ ...th, width: "42px" }}>HS<br />Code</th>
              <th style={th}>Item</th>
              <th style={{ ...th, width: "44px" }}>Type</th>
              <th style={{ ...th, width: "62px" }}>Gross Wt<br /><span style={{ fontWeight: 400, fontSize: "8px" }}>(gm)</span></th>
              <th style={{ ...th, width: "66px" }}>Less/St. Wt<br /><span style={{ fontWeight: 400, fontSize: "8px" }}>(gm)</span></th>
              <th style={{ ...th, width: "58px" }}>Net Wt<br /><span style={{ fontWeight: 400, fontSize: "8px" }}>(gm)</span></th>
              <th style={{ ...th, width: "56px" }}>Waste<br /><span style={{ fontWeight: 400, fontSize: "8px" }}>(gm)</span></th>
              <th style={{ ...th, width: "62px" }}>Total Wt<br /><span style={{ fontWeight: 400, fontSize: "8px" }}>(gm)</span></th>
              <th style={{ ...th, width: "64px" }}>Rate<br /><span style={{ fontWeight: 400, fontSize: "8px" }}>(gm)</span></th>
              <th style={{ ...th, width: "78px" }}>Amount</th>
              <th style={{ ...th, width: "70px" }}>Stone Amt</th>
              <th style={{ ...th, width: "68px" }}>Making</th>
              <th style={{ ...th, width: "80px" }}>Total<br />Amount</th>
            </tr>
          </thead>
          <tbody>
            {items.map((r, i) => {
              const m = docRowMath(r);
              return (
                <tr key={r.id ?? i}>
                  <td style={{ ...cell, textAlign: "center" }}>{i + 1}</td>
                  <td style={cell}></td>
                  <td style={cell}>
                    {(() => {
                      const info = r.inventory_item_id ? itemInfo[r.inventory_item_id] : undefined;
                      const d = info?.description;
                      return (
                        <div style={{ display: "flex", gap: "5px", alignItems: "flex-start" }}>
                          <div>
                            {r.description}{m.qty > 1 ? ` ×${m.qty}` : ""}
                            {d && (
                              <div style={{ fontSize: "7.5px", color: "#666", fontStyle: "italic" }}>
                                {d.length > DESC_INLINE_MAX ? `${d.slice(0, DESC_INLINE_MAX - 1)}… (see remarks)` : d}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </td>
                  <td style={{ ...cell, textAlign: "center", textTransform: "capitalize" }}>
                    {r.metal ?? ""}<br />{r.purity ?? ""}
                  </td>
                  <td style={rr}>{n3(m.grossWt)}</td>
                  <td style={rr}>{n2(m.stoneWt)}</td>
                  <td style={rr}>
                    {n3(m.netWt)}
                    <div style={{ fontSize: "7.5px", color: "#666" }}>{gramsToTola(m.netWt).toFixed(4)} tl</div>
                  </td>
                  <td style={rr}>
                    {n3(m.wastageWt)}
                    {r.wastage_type === "percentage" && Number(r.wastage_input) > 0 && (
                      <div style={{ fontSize: "7.5px", color: "#666" }}>({r.wastage_input}%)</div>
                    )}
                  </td>
                  <td style={rr}>
                    {n3(m.totalWt)}
                    <div style={{ fontSize: "7.5px", color: "#666" }}>{gramsToTola(m.totalWt).toFixed(4)} tl</div>
                  </td>
                  <td style={rr}>
                    {n3(m.rate)}
                    <div style={{ fontSize: "7.5px", color: "#666" }}>{n2(ratePerTola(m.rate))}/tl</div>
                  </td>

                  <td style={rr}>{n2(m.goldAmt)}</td>
                  <td style={rr}>{m.stoneAmt ? n2(m.stoneAmt) : ""}</td>
                  <td style={rr}>
                    {m.making ? n2(m.making) : ""}
                    {r.making_type === "percentage" && Number(r.making_input) > 0 && (
                      <div style={{ fontSize: "7.5px", color: "#666" }}>({r.making_input}%)</div>
                    )}
                    {r.making_type === "per_gram" && Number(r.making_input) > 0 && (
                      <div style={{ fontSize: "7.5px", color: "#666" }}>({r.making_input}/g)</div>
                    )}
                  </td>
                  <td style={{ ...rr, fontWeight: 600 }}>{n2(m.rowTotal)}</td>
                </tr>
              );
            })}
            <tr className="pd-filler">
              {Array.from({ length: 14 }).map((_, i) => (
                <td
                  key={i}
                  style={{
                    height: "0px",
                    borderLeft: bd,
                    borderRight: bd,
                    borderBottom: "1.5px solid #000",
                  }}
                ></td>
              ))}
            </tr>

          </tbody>
        </table>

        {/* FOOTER BAND */}
        <div className="pd-keep pd-tail" style={{ display: "table", width: "100%", tableLayout: "fixed", fontSize: "10px" }}>
          <div style={{ display: "table-cell", verticalAlign: "top", padding: "6px 10px", borderRight: bd }}>
            <div><b>In Words:</b> {amountInWords(netTotal)}</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "5px" }}>
              {items.map((r, i) => {
                const photo = itemInfo[r.inventory_item_id]?.photo;
                return photo ? <div key={r.id ?? i} className="pd-keep" style={{ width: "96px" }}>
                  <img src={photo} alt={`Item ${i + 1} photo`} onError={() => recordPrintDiagnostic(doc.invoice_number ?? domId, "image", `Item ${i + 1}: photo failed to load`)} style={{ width: "96px", height: "88px", objectFit: "contain" }} />
                  <div style={{ fontSize: "8px", textAlign: "center" }}>SN {i + 1}</div>
                </div> : null;
              })}
            </div>
            {(doc.notes || descNotes.length > 0) && <div style={{ marginTop: "4px", fontSize: "8.5px" }}><b>Remarks:</b> {doc.notes ?? ""}</div>}
            {descNotes.length > 0 && (
              <div style={{ marginTop: "3px", fontSize: "8.5px", color: "#555" }}>
                {descNotes.map((x) => <div key={x.sn}>SN {x.sn}: {x.d}</div>)}
              </div>
            )}
            <span data-pd-ready={infoReady && rateReady && fineReady && (profile as any)._loaded ? "1" : "0"} style={{ display: "none" }} />
          </div>

          {isInvoice && (
            <div style={{ display: "table-cell", verticalAlign: "top", width: "230px", borderRight: "1.5px solid #000" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "10px" }}>
                <tbody>
                  <tr><th colSpan={2} style={{ border: bd, padding: "3px", textAlign: "center" }}>Payment Mode</th></tr>
                  {oldGold > 0 && (
                    <tr>
                      <td style={{ border: bd, padding: "3px 6px" }}>Old Metal</td>
                      <td style={{ border: bd, padding: "3px 6px", textAlign: "right" }}>
                        {n2(oldMetalValue)}
                        {oldGoldEq && <div style={{ fontSize: "8px", color: "#777" }}>{oldGoldEq}</div>}
                      </td>
                    </tr>
                  )}
                  {advanceReceived > 0 && (advanceRows.length ? advanceRows.map((a, i) => {
                    const d = String(a.paid_at ?? "").slice(0, 10);
                    return (
                      <tr key={`adv-${i}`}>
                        <td style={{ border: bd, padding: "3px 6px" }}>
                          Advance{a.order_id ? " (order)" : ""}
                          {d && <div style={{ fontSize: "8px", color: "#777" }}>Paid {d} ({toBS(d)})</div>}
                        </td>
                        <td style={{ border: bd, padding: "3px 6px", textAlign: "right" }}>{n2(a.amount)}</td>
                      </tr>
                    );
                  }) : (
                    <tr>
                      <td style={{ border: bd, padding: "3px 6px" }}>Advance</td>
                      <td style={{ border: bd, padding: "3px 6px", textAlign: "right" }}>{n2(advanceReceived)}</td>
                    </tr>
                  ))}
                  {modeRows.map(([method, amt]) => (
                    <tr key={method}>
                      <td style={{ border: bd, padding: "3px 6px" }}>{PAYMENT_LABEL[method] ?? method}</td>
                      <td style={{ border: bd, padding: "3px 6px", textAlign: "right" }}>{n2(amt)}</td>
                    </tr>
                  ))}
                  {rec.refundRows.map(([method, amt]) => (
                    <tr key={`refund-${method}`}>
                      <td style={{ border: bd, padding: "3px 6px" }}>
                        Less: Returned to Customer ({PAYMENT_LABEL[method] ?? method})
                      </td>
                      <td style={{ border: bd, padding: "3px 6px", textAlign: "right" }}>({n2(amt)})</td>
                    </tr>
                  ))}
                  {rec.changeRows.map(([method, amt]) => (
                    <tr key={`change-${method}`}>
                      <td style={{ border: bd, padding: "3px 6px" }}>
                        Less: Change Returned ({PAYMENT_LABEL[method] ?? method})
                      </td>
                      <td style={{ border: bd, padding: "3px 6px", textAlign: "right" }}>({n2(amt)})</td>
                    </tr>
                  ))}


                  {totalReceived === 0 && (
                    <tr><td style={{ border: bd, padding: "3px 6px" }} colSpan={2}>—</td></tr>
                  )}
                  <tr>
                    <td style={{ border: bd, padding: "3px 6px", fontWeight: "bold" }}>Total Received</td>
                    <td style={{ border: bd, padding: "3px 6px", textAlign: "right", fontWeight: "bold" }}>{n2(totalReceived)}</td>
                  </tr>
                  {rec.keptOnOrder > 0 && (
                    <tr>
                      <td style={{ border: bd, padding: "3px 6px" }}>Kept on Order</td>
                      <td style={{ border: bd, padding: "3px 6px", textAlign: "right" }}>{n2(rec.keptOnOrder)}</td>
                    </tr>
                  )}
                  {rec.taxes > 0 && (
                    <tr>
                      <td style={{ border: bd, padding: "3px 6px" }}>{vat > 0 ? "Taxes (VAT + SD)" : "Taxes (SD)"}</td>
                      <td style={{ border: bd, padding: "3px 6px", textAlign: "right" }}>{n2(rec.taxes)}</td>
                    </tr>
                  )}
                  <tr>
                    <td style={{ border: bd, padding: "3px 6px", fontWeight: "bold" }}>Net Payable</td>
                    <td style={{ border: bd, padding: "3px 6px", textAlign: "right", fontWeight: "bold" }}>{n2(netPayable)}</td>
                  </tr>
                  {balanceDue > 0 && (
                    <tr>
                      <td style={{ border: bd, padding: "3px 6px", fontWeight: "bold" }}>Balance Due</td>
                      <td style={{ border: bd, padding: "3px 6px", textAlign: "right", fontWeight: "bold" }}>{n2(balanceDue)}</td>
                    </tr>
                  )}



                </tbody>
              </table>
            </div>
          )}

          <div style={{ display: "table-cell", verticalAlign: "top", width: "260px" }}>
            {tot("Amount", n2(gross), { fontWeight: "bold", fontSize: "13px" })}
            {tot("Discount", n2(discount))}
            {tot("Total", n2(afterDiscount), { borderBottom: bd })}
            {tot("Non Taxable Amt", n2(stones))}
            {tot("Customer Old Metal", n2(oldMetalValue))}
            {oldGoldEq && (
              <div style={{ padding: "0 8px 3px", fontSize: "8.5px", color: "#777", textAlign: "right" }}>{oldGoldEq}</div>
            )}

            {vat > 0 && tot(`VAT ${doc.vat_rate}% (stones)`, n2(vat))}
            {tot("SD Taxable Amt", n2(sdTaxable))}
            {tot(`SD Tax (${sdRate}%)`, n2(sdTax))}
            {rec.roundOff !== 0 && tot("Round Off", `${rec.roundOff < 0 ? "-" : "+"} ${n2(Math.abs(rec.roundOff))}`)}
            {tot("Net Total", n2(netTotal), { fontWeight: "bold", fontSize: "13px", borderTop: bd, borderBottom: bd })}
            {advanceReceived > 0 && tot("Less: Advance Paid", n2(advanceReceived))}
            {tot("Net Payable", n2(netPayable), { fontWeight: "bold", fontSize: "13px", borderBottom: bd })}
            {refundPaid > 0 && tot("Return to Customer", n2(refundPaid), { fontWeight: "bold" })}
            {rec.changeReturned > 0 && tot("Change Returned", n2(rec.changeReturned))}


          </div>
        </div>

        {/* TERMS + SIGNATURES */}
        <div className="pd-keep pd-tail">
        <div style={{ textAlign: "center", fontSize: "10px", padding: "6px", borderTop: "1.5px solid #000" }}>
          {isInvoice
            ? profile.terms_np
            : "This estimate is based on today's metal rates and is valid until the date stated above."}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px", padding: "16px 14px 4px" }}>
          <span>Cashier: <b>{cashierName ?? ""}</b></span>
          <span>Customer:</span>
          <span>{profile.name_en}:</span>
        </div>
        <div style={{ fontSize: "8.5px", color: "#777", padding: "4px 14px 6px" }}>
          ({toNepaliDigits(1)} तोला = {toNepaliDigits(TOLA_IN_GRAMS.toFixed(3))} ग्राम)
          {tolaRate ? ` · 24 क्यारेट 1 तोला सुनको मुल्य (${toBS(rateDate)}): ${Math.round(tolaRate).toLocaleString("en-IN")}` : ""}
        </div>
        </div>
      </div>
    </div>
  );
}


/** Mounts a draft bill off-screen, then opens the print preview once images have loaded. */
export function DraftBillPreview({ doc, items, payments = [], keptOnOrder = 0, onDone }: {
  doc: any; items: any[]; payments?: any[]; keptOnOrder?: number; onDone: () => void;
}) {
  const domId = "draft-bill-print";
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await waitForPrintReady(domId);
      if (cancelled) return;
      printDocument(domId, "Draft bill (not posted)", "Draft-bill");
      onDone();
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <PrintDocument kind="invoice" draft doc={doc} items={items} payments={payments} keptOnOrder={keptOnOrder} domId={domId} />;
}
