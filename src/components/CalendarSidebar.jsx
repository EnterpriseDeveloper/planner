import Image from "next/image";
import { BookOpen, Building2, Calendar, Check, Copy, DoorOpen, Edit, GraduationCap, Plus, Trash2, User, Users } from "lucide-react";
import { readCalendarDate } from "./calendar-date";

const tabs = [
  ["participants", "Teilnehmer", Users],
  ["lecturers", "Dozenten", GraduationCap],
  ["programs", "Maßnahmen", BookOpen],
  ["rooms", "Räume", DoorOpen],
  ["calendars", "Kalender", Calendar],
  ["locations", "Standorte", Building2],
];

function IconAction({ icon: Icon, label, onClick }) {
  return <button type="button" className="btn-ghost rounded-md p-1.5 shrink-0" aria-label={label} title={label} onClick={onClick}>
    <Icon size={14} />
  </button>;
}

function Section({ title, count, addLabel, onAdd, children }) {
  return <section className="space-y-2 animate-fade-in">
    <div className="flex items-center justify-between mb-3">
      <h2 className="font-normal text-sm text-muted-foreground uppercase">{title} ({count})</h2>
      <button type="button" className="btn btn-ghost" aria-label={addLabel} title={addLabel} onClick={onAdd}>
        <Plus size={18} />
      </button>
    </div>
    {children}
  </section>;
}

function Filter({ icon: Icon, children, selected, onClick }) {
  return <button type="button" className={`list-item w-full text-left text-sm ${selected ? "bg-primary/10" : ""}`}
    aria-pressed={selected} onClick={onClick}>
    <Icon size={14} className="mr-2 text-muted-foreground" />
    <span className="flex-1">{children}</span>
    {selected && <Check size={14} className="text-primary" />}
  </button>;
}

function Record({ item, icon: Icon, color, avatar, dot, description, selected, onSelect, onEdit, onDelete, onView, onCopy, children }) {
  const marker = dot ? <span className="w-4 h-4 rounded-full shrink-0" style={{ backgroundColor: color }} /> :
    <span className={`w-8 h-8 shrink-0 flex items-center justify-center ${avatar ? "rounded-full" : "rounded-lg"} ${color ? "text-white" : "bg-accent text-muted-foreground"}`}
      style={{ backgroundColor: color }}>
      {avatar ? item.name.charAt(0).toUpperCase() : Icon && <Icon size={16} />}
    </span>;
  const content = <>
    {marker}
    <span className="flex-1 min-w-0">
      <span className="block text-sm font-medium truncate" title={item.name}>{item.name}</span>
      {description && <span className="block text-xs text-muted-foreground truncate" title={description}>{description}</span>}
      {children}
    </span>
    {selected && <Check size={14} className="text-primary shrink-0" />}
  </>;
  return <div className={`card flex items-center gap-1 ${selected ? "border-primary bg-primary/5" : ""}`}>
    {onSelect ? <button type="button" className="flex flex-1 items-center gap-2 min-w-0 text-left rounded-md"
      aria-pressed={Boolean(selected)} onClick={onSelect}>{content}</button> :
      <div className="flex flex-1 items-center gap-2 min-w-0">{content}</div>}
    {onView && <IconAction icon={User} label={item.name + " · Akte"} onClick={onView} />}
    {onEdit && <IconAction icon={Edit} label={item.name + " bearbeiten"} onClick={onEdit} />}
    {onCopy && <IconAction icon={Copy} label={item.name + " · Termine kopieren"} onClick={onCopy} />}
    <IconAction icon={Trash2} label={item.name + " löschen"} onClick={onDelete} />
  </div>;
}

export default function CalendarSidebar({
  activeTab, setActiveTab, mobileOpen, role, locationName, catalogs, open, remove, copy, viewParticipant,
  activeParticipants, setActiveParticipants, calendarFilter, selectCalendar, roomFilter, selectRoom,
  locationId, selectLocation, migrate,
}) {
  const { participants, lecturers, programs, rooms, calendars, locations, partners } = catalogs;
  const [key, title, Icon] = tabs.find(([key]) => key === activeTab) ?? tabs[0];
  const items = catalogs[key];
  const singular = { participants: "Teilnehmer", lecturers: "Dozent", programs: "Maßnahme", rooms: "Raum", calendars: "Kalender", locations: "Standort" };
  const creationLabel = key === "programs" ? "Neue Maßnahme" : "Neuer " + singular[key];
  function toggleParticipant(id) {
    setActiveParticipants((selected) => selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]);
  }

  return <aside id="calendar-sidebar" className={`sidebar shrink-0 h-screen overflow-y-auto ${mobileOpen ? "sidebar-open" : ""}`}>
    <div className="flex items-center gap-3 p-4 border-b border-border">
      <Image src="/bak-logo.png" alt="" width={46} height={48} className="w-[46px] h-12 shrink-0 object-contain" />
      <div>
        <div className="text-lg font-heading font-bold">Bildungsakademie Kiel</div>
        <p className="text-xs text-muted-foreground mt-0.5">Terminkalender</p>
        {locationName && <p className="text-xs text-primary">{locationName}</p>}
      </div>
    </div>
    <div className="p-4">
      <nav className="flex bg-accent rounded-lg p-1 mb-4" aria-label="Kalendernavigation">
        {tabs.filter(([name]) => name !== "locations" || role === "admin").map(([name, label, TabIcon]) => (
          <button type="button" key={name} title={label} aria-label={label} aria-pressed={key === name}
            className={`flex-1 flex justify-center py-2 rounded-md ${key === name ? "bg-surface shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
            onClick={() => setActiveTab(name)}><TabIcon size={16} /></button>
        ))}
      </nav>
      <Section title={title} count={items.length} addLabel={creationLabel} onAdd={() => open(key)}>
        {key === "participants" && <Filter icon={Users} selected={!activeParticipants.length} onClick={() => setActiveParticipants([])}>Alle anzeigen</Filter>}
        {key === "calendars" && <Filter icon={Calendar} selected={!calendarFilter} onClick={() => selectCalendar("")}>Alle Kalender</Filter>}
        {key === "rooms" && roomFilter && <Filter icon={DoorOpen} selected={false} onClick={() => selectRoom("")}>Alle Räume</Filter>}
        {key === "locations" && locationId && <Filter icon={Building2} selected={false} onClick={() => selectLocation("")}>Alle Standorte</Filter>}
        {!items.length && ["programs", "rooms"].includes(key) && <div className="text-center py-4 text-sm text-muted-foreground">
          <Icon size={24} className="mx-auto mb-2 opacity-30" />
          <p>Keine {title}</p>
          <button type="button" onClick={() => open(key)} className="text-primary text-xs hover:underline mt-1">
            + {key === "programs" ? "Erste Maßnahme" : "Raum"} erstellen
          </button>
        </div>}
        {key === "participants" && participants.map((item) => <Record key={item.id} item={item} avatar color={item.color}
          description={item.program_start && readCalendarDate(item.program_start).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })}
          selected={activeParticipants.includes(item.id)} onSelect={() => toggleParticipant(item.id)}
          onView={() => viewParticipant(item)} onEdit={() => open(key, item)} onDelete={() => remove(key, item)} />)}
        {key === "lecturers" && lecturers.map((item) => <Record key={item.id} item={item} avatar color={item.color}
          description={item.user?.email} onEdit={() => open(key, item)} onDelete={() => remove(key, item)} />)}
        {key === "programs" && programs.map((item) => <Record key={item.id} item={item} icon={BookOpen}
          description={`${item.total_ue} UE`} onEdit={() => open(key, item)} onDelete={() => remove(key, item)} />)}
        {key === "rooms" && rooms.map((item) => <Record key={item.id} item={item} icon={DoorOpen} color={item.color}
          description={item.capacity ? `${item.capacity} Plätze` : undefined} selected={roomFilter === item.id}
          onSelect={() => selectRoom(roomFilter === item.id ? "" : item.id)} onEdit={() => open(key, item)} onDelete={() => remove(key, item)} />)}
        {key === "calendars" && calendars.map((item) => <Record key={item.id} item={item} dot color={item.color}
          selected={calendarFilter === item.id} onSelect={() => selectCalendar(item.id)}
          onCopy={() => copy(item)} onDelete={() => remove(key, item)} />)}
        {key === "calendars" && calendarFilter && <button type="button" className="text-primary text-xs hover:underline"
          onClick={() => open(key, calendars.find(({ id }) => id === calendarFilter))}>Kalender bearbeiten</button>}
        {key === "locations" && locations.map((item) => <Record key={item.id} item={item} icon={Building2}
          description={item.address} selected={locationId === item.id}
          onSelect={() => selectLocation(locationId === item.id ? "" : item.id)}
          onEdit={() => open(key, item)} onDelete={() => remove(key, item)} />)}
      </Section>
      {key === "locations" && <div className="mt-4">
        <Section title="Partner" count={partners.length} addLabel="Neuer Partner" onAdd={() => open("partners")}>
          {partners.map((item) => <Record key={item.id} item={item} avatar description={item.email}
            onEdit={() => open("partners", item)} onDelete={() => remove("partners", item)}>
            <span className={`inline-block px-2 py-0.5 rounded-full text-xs ${item.is_active ? "bg-success/10 text-success" : "bg-accent text-muted-foreground"}`}>{item.is_active ? "Aktiv" : "Inaktiv"}</span>
            <span className="block text-xs text-primary">{locations.find(({ id }) => id === item.location_id)?.name}</span>
          </Record>)}
        </Section>
        {locations.some(({ is_main }) => is_main) && <button type="button" className="mt-4 text-xs text-primary hover:underline"
          onClick={migrate}>Bestehende Einträge dem Hauptstandort zuordnen</button>}
      </div>}
    </div>
  </aside>;
}
