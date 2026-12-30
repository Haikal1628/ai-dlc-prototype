"use client";
import { useId, useState } from "react";
import { APP_TIME_ZONE_LABEL, appDate, formatDateTimeLong, monthsIn } from "../lib/format";
import { parseTimeInput, resolveTime, TIME_UNITS, timeInputValue, type TimeUnit } from "../lib/time-range";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import { Calendar } from "./calendar";
import { Field } from "./field";
import { Switch } from "./form-options";
import { TimeRangeSelect } from "./time-range-parts";
import { timeWordsOf, useKitT } from "./kit-words";

type Mode = "absolute" | "relative" | "now";
const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);
export default function TimeEndpointEditor({ endpoint, value, onChange }: { endpoint: "start" | "end"; value: string; onChange: (value: string) => void }) {
  const [clock] = useState(Date.now), [mode, setMode] = useState<Mode>(value === "now" ? "now" : value.startsWith("now") ? "relative" : "absolute");
  const initial = resolveTime(value, clock) ?? clock, id = useId();
  const [absolute, setAbsolute] = useState(timeInputValue(initial));
  const match = /^now([+-])(\d+)([smhdwMy])(?:\/([smhdwMy]))?$/.exec(value);
  const [count, setCount] = useState(match?.[2] ?? "15"), [offset, setOffset] = useState(`${match?.[1] ?? "-"}${match?.[3] ?? "m"}`);
  const [rounded, setRounded] = useState(!!match?.[4]);
  const expression = `now${offset[0]}${count}${offset[1]}${rounded ? `/${offset[1]}` : ""}`;
  const relative = /^\d+$/.test(count) && Number(count) > 0 ? resolveTime(expression, clock) : null;
  const parsed = parseTimeInput(absolute), ms = parsed ? Date.parse(parsed) : initial;
  const day = appDate(ms), time = timeInputValue(ms).slice(11, 16);
  function selectDay(date: string) { setAbsolute(`${date} ${timeInputValue(ms).slice(11)}`); }
  function selectTime(time: string) { setAbsolute(`${day} ${time}:00.000`); }
  const nearest = `${time.slice(0, 3)}${Number(time.slice(3)) < 30 ? "00" : "30"}`;
  const k = useKitT(), w = timeWordsOf(k), start = endpoint === "start";
  const name = k(start ? "kit.startName" : "kit.endName");
  return <Tabs value={mode} onValueChange={value => setMode(value as Mode)} className="gap-4">
    <TabsList aria-label={k("kit.timeMode", { name })} className="w-fit gap-4"><TabsTrigger value="absolute">{k("kit.absolute")}</TabsTrigger><TabsTrigger value="relative">{k("kit.relative")}</TabsTrigger><TabsTrigger value="now">{k("kit.nowTab")}</TabsTrigger></TabsList>
    <TabsContent value="absolute" className="grid gap-4 data-[state=inactive]:hidden">
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_5rem] gap-3">
        <Calendar value={day} initialMonth={day} today={appDate(clock)} showFooter={false} onValueChange={selectDay} label={k("kit.dateCalendar", { name })} className="w-full gap-2 rounded-none border-0 p-0 pointer-coarse:w-full pointer-coarse:p-0" />
        <div role="listbox" aria-label={k("kit.timeOfDay", { name })} className="scroll-quiet max-h-72 min-w-0 overflow-y-auto" ref={el => { if (el) { const option = el.querySelector<HTMLElement>('[data-time-nearest]' ); if (option) el.scrollTop = option.offsetTop - el.offsetTop - el.clientHeight / 2; } }}>
          {TIMES.map((item, i) => <button key={item} type="button" role="option" aria-selected={item === time} data-time-nearest={item === nearest ? "" : undefined} tabIndex={item === nearest ? 0 : -1} className="block h-8 w-full cursor-pointer rounded-md px-2 text-left text-body-sm outline-none hover:bg-tray focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary aria-selected:bg-tray pointer-coarse:h-11" onClick={() => selectTime(item)} onKeyDown={event => {
            const next = event.key === "ArrowDown" ? Math.min(47, i + 1) : event.key === "ArrowUp" ? Math.max(0, i - 1) : event.key === "Home" ? 0 : event.key === "End" ? 47 : null;
            if (next !== null) { event.preventDefault(); selectTime(TIMES[next]!); (event.currentTarget.parentElement?.children[next] as HTMLButtonElement)?.focus(); }
          }}>{item}</button>)}
        </div>
      </div>
      <Field id={`${id}-absolute`} label={k("kit.endpointDate", { name })} note={`YYYY-MM-DD HH:mm:ss.SSS · ${APP_TIME_ZONE_LABEL}`}><Input id={`${id}-absolute`} value={absolute} aria-invalid={!parsed || undefined} onChange={event => setAbsolute(event.target.value)} /></Field>
      <Button variant="secondary" disabled={!parsed} onClick={() => { if (parsed) onChange(parsed); }}>{k(start ? "kit.setStart" : "kit.setEnd")}</Button>
    </TabsContent>
    <TabsContent value="relative" className="grid gap-4 data-[state=inactive]:hidden">
      <div className="flex gap-2"><Input type="number" min={1} max={999999} step={1} className="w-20" aria-label={k("kit.relativeAmount", { name })} value={count} aria-invalid={relative === null || undefined} onChange={event => setCount(event.target.value)} /><TimeRangeSelect label={k("kit.relativeUnit", { name })} className="flex-1" value={offset} onChange={setOffset} options={TIME_UNITS.flatMap(unit => [{ value: `-${unit}`, label: k("kit.ago", { unit: w.unit[unit] }) }, { value: `+${unit}`, label: k("kit.fromNow", { unit: w.unit[unit] }) }])} /></div>
      <div className="flex items-center gap-1"><Switch aria-label={k(start ? "kit.roundStart" : "kit.roundEnd")} checked={rounded} onChange={event => setRounded(event.target.checked)} /><span className="text-body-sm">{k("kit.roundTo", { unit: w.one[offset[1] as TimeUnit] })}</span></div>
      <Field id={`${id}-relative`} label={k("kit.endpointDate", { name })} note={k("kit.resolvedNote")}><Input id={`${id}-relative`} readOnly value={relative === null ? k("kit.invalidRelative") : monthsIn(k.lang, formatDateTimeLong(relative))} /></Field>
      <Button variant="secondary" disabled={relative === null} onClick={() => onChange(expression)}>{k(start ? "kit.setStart" : "kit.setEnd")}</Button>
    </TabsContent>
    <TabsContent value="now" className="grid gap-4 data-[state=inactive]:hidden"><p className="text-body-sm text-fg-2">{k("kit.nowText")}</p><Button variant="ghost" className="bg-tray" onClick={() => onChange("now")}>{k(start ? "kit.setStartNow" : "kit.setEndNow")}</Button></TabsContent>
    <p className="text-caption text-fg-3">{k("kit.applyInHeader")}</p>
  </Tabs>;
}
