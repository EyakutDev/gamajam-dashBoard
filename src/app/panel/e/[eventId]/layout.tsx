import { EventThemeScope } from "@/components/event-theme";
import { PanelNav } from "@/components/panel-nav";
import { buildMenu, getPanelEvent } from "@/modules/panel/context";
import { PHASE_LABEL } from "@/components/journey";

export default async function EventPanelLayout({ children, params }: { children: React.ReactNode; params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const { event, roles } = await getPanelEvent(eventId);
  const menu = buildMenu(eventId, roles);
  return (
    <EventThemeScope plain theme={event.activeTheme} className="flex flex-1 flex-wrap">
      <aside className="w-full shrink-0 bg-[#1b2c25] px-4 py-5 text-[#f6f3ec] lg:w-64">
        <div className="mb-5 px-3">
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#a39b8c]">{event.year} · {PHASE_LABEL[event.phase]}</p>
          <p className="font-heading text-lg font-extrabold leading-tight">{event.name}</p>
        </div>
        <PanelNav items={menu} title={event.name} />
      </aside>
      <main className="min-w-0 flex-[999_1_560px] p-5 sm:p-8">{children}</main>
    </EventThemeScope>
  );
}
