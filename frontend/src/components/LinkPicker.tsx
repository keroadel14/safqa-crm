import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api";

export interface Link { dealId?: string; leadId?: string }

/** Optional "related deal / related lead" selectors. Only records the user may see are returned by the API. */
export function LinkPicker({ value, onChange }: { value: Link; onChange: (v: Link) => void }) {
  const { t } = useTranslation();
  const deals = useQuery({ queryKey: ["board"], queryFn: async () => (await api.get<{ deals: { id: string; name: string }[] }>("/deals/board")).data });
  const leads = useQuery({ queryKey: ["leads", "pick"], queryFn: async () => (await api.get<{ items: { id: string; firstName: string; lastName: string }[] }>("/leads", { params: { pageSize: 100 } })).data });
  return (
    <>
      <label className="block text-sm">{t("linkLead")}
        <select className="input mt-1" value={value.leadId ?? ""} onChange={e => onChange({ ...value, leadId: e.target.value || undefined })}>
          <option value="">{t("noneOption")}</option>
          {leads.data?.items.map(l => <option key={l.id} value={l.id}>{l.firstName} {l.lastName}</option>)}
        </select>
      </label>
      <label className="block text-sm">{t("linkDeal")}
        <select className="input mt-1" value={value.dealId ?? ""} onChange={e => onChange({ ...value, dealId: e.target.value || undefined })}>
          <option value="">{t("noneOption")}</option>
          {deals.data?.deals.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </label>
    </>
  );
}
