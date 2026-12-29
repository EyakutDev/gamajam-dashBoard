import { EventThemeScope } from "@/components/event-theme";
import { PanelNav } from "@/components/panel-nav";
import { TownScene } from "@/components/panel-pixels";
import { buildMenu, getPanelEvent } from "@/modules/panel/context";
import { PHASE_LABEL } from "@/components/journey";

export default async function EventPanelLayout({ children, params }: { children: React.ReactNode; params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const { event, roles } = await getPanelEvent(eventId);
  const menu = buildMenu(eventId, roles);
  return (
    <EventThemeScope plain theme={event.activeTheme} className="flex flex-1 flex-wrap">
      <aside className="w-full shrink-0 bg-[#1b2c25] text-[#f5eedd] lg:w-[272px] dark:lg:border-r-2 dark:lg:border-[#3d5a4d]">
        <div data-panel-scroll className="lg:sticky lg:top-0 lg:max-h-[calc(100dvh-68px)] lg:overflow-y-auto lg:[scrollbar-color:#5d7a6c_transparent] lg:[scrollbar-width:thin]">
          <TownScene className="hidden w-full lg:block" />
          <div className="relative mx-4 mt-4 border-[3px] border-[#14211c] bg-[#f2b134] px-3 py-2.5 text-[#1b2c25] shadow-[0_4px_0_#0e1814] lg:-mt-3.5">
            <p className="font-hand text-[23px] leading-none">{event.name}</p>
            <p className="mt-1.5 text-sm leading-tight">{event.year} · {PHASE_LABEL[event.phase]} aşaması</p>
          </div>
          <div className="px-4 pb-6 pt-5"><PanelNav items={menu} title={event.name} /></div>
        </div>
      </aside>
      <main className="min-w-0 flex-[999_1_560px] p-5 sm:p-8">{children}</main>
    </EventThemeScope>
  );
}
