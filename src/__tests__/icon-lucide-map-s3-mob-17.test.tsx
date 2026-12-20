import { render, screen } from "@testing-library/react-native";
import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import { join, relative } from "path";

import { Icon, ICONS } from "@/components/ui/icon";
import type { IconName } from "@/components/ui/icon";

/**
 * S3-MOB-17: the name map of `sprint-4/dev/ma.md` §B with the PO's answers (po.md §11.1):
 * every name the app draws → the Lucide component at the web's version (the web's icon where
 * the web shows the same tab, menu entry or action; otherwise today's picture). One line per
 * name: a change here is a change of a picture on the phones, for the Mac's icon sheet.
 */
const MAP: Record<IconName, string> = {
  "alert-circle": "CircleAlert",
  "alert-triangle": "TriangleAlert",
  "arrow-left": "ArrowLeft",
  "badge-euro": "BadgeEuro",
  ban: "Ban",
  bell: "Bell",
  box: "Package",
  calendar: "Calendar",
  "calendar-plus": "CalendarPlus",
  camera: "Camera",
  check: "Check",
  "check-square": "SquareCheckBig",
  "chevron-down": "ChevronDown",
  "chevron-left": "ChevronLeft",
  "chevron-right": "ChevronRight",
  "circle-dashed": "CircleDashed",
  clipboard: "Calculator",
  cloud: "Cloud",
  "cloud-drizzle": "CloudDrizzle",
  "cloud-lightning": "CloudLightning",
  "cloud-off": "CloudOff",
  "cloud-rain": "CloudRain",
  "cloud-snow": "CloudSnow",
  contrast: "Contrast",
  "credit-card": "CreditCard",
  download: "Download",
  "edit-3": "Pencil",
  "file-text": "FileText",
  grid: "Menu",
  "help-circle": "CircleQuestionMark",
  home: "House",
  hourglass: "Hourglass",
  image: "Image",
  "image-plus": "ImagePlus",
  images: "Images",
  info: "Info",
  lock: "Lock",
  "map-pin": "MapPin",
  "list-checks": "ListChecks",
  "message-circle": "MessageCircle",
  mic: "Mic",
  minus: "Minus",
  "more-horizontal": "Ellipsis",
  "more-vertical": "EllipsisVertical",
  package: "Library",
  paperclip: "Paperclip",
  pause: "Pause",
  play: "Play",
  plus: "Plus",
  printer: "Printer",
  "receipt-euro": "ReceiptEuro",
  "refresh-cw": "RefreshCw",
  "rotate-ccw": "RotateCcw",
  ruler: "Ruler",
  search: "Search",
  send: "Send",
  settings: "SlidersHorizontal",
  share: "Share",
  sliders: "SlidersVertical",
  square: "Square",
  "square-kanban": "SquareKanban",
  "sticky-note": "StickyNote",
  sun: "Sun",
  tool: "Wrench",
  "trash-2": "Trash2",
  user: "User",
  "user-plus": "UserPlus",
  "user-x": "UserX",
  users: "HardHat",
  wind: "Wind",
  x: "X",
};

const ROOT = join(__dirname, "..", "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

type HostJson = {
  type: string;
  props: Record<string, unknown>;
  children: unknown[] | null;
};

describe("Icon: every name draws one Lucide icon (S3-MOB-17)", () => {
  // 61 names of S3-MOB-17, and 9 of the weekly plan ("Kế hoạch tuần": its results, its
  // reasons and its carry-over, the web's icons), then 2 of its phone screen (the quantity
  // stepper's minus, the owner's checklist).
  it("serves exactly the 71 names of the map: no unknown name, none missing", () => {
    expect(Object.keys(ICONS).sort()).toEqual(Object.keys(MAP).sort());
    expect(Object.keys(ICONS)).toHaveLength(71);
  });

  it.each(Object.entries(MAP))("%s is Lucide's %s", (name, component) => {
    expect(
      (ICONS[name as IconName] as { displayName?: string }).displayName,
    ).toBe(component);
  });

  it.each(Object.keys(MAP) as IconName[])(
    "%s renders a Lucide svg at the asked size and colour",
    async (name) => {
      await render(<Icon name={name} size={18} color="#3f5e36" />);
      const svg = screen.toJSON() as HostJson;
      expect(svg.type).toBe("RNSVGSvgView");
      expect(svg.props).toMatchObject({
        width: 18,
        height: 18,
        stroke: "#3f5e36",
        strokeWidth: 2,
        fill: "none",
      });
      expect(svg.children?.length ?? 0).toBeGreaterThan(0);
    },
  );

  it("draws 24 px by default, and a test id sits on a box holding the svg", async () => {
    await render(<Icon name="arrow-left" color="#1f2e17" testID="back" />);
    const svg = screen.getByTestId("back").children[0] as {
      props: Record<string, unknown>;
    };
    expect(svg.props).toMatchObject({
      width: 24,
      height: 24,
      stroke: "#1f2e17",
    });
  });

  it("a name outside the map draws nothing and does not throw", async () => {
    await render(<Icon name={"compass" as IconName} color="#000" />);
    expect(screen.toJSON()).toBeNull();
  });
});

describe("One icon file, the web's icons where the web shows the same thing", () => {
  it("icon.tsx is the only file that imports the icon package; Feather is gone", () => {
    const importers: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) {
          if (entry !== "__tests__") walk(path);
        } else if (/\.tsx?$/.test(entry)) {
          const text = readFileSync(path, "utf8");
          if (/lucide-react-native|@expo\/vector-icons/.test(text))
            importers.push(relative(ROOT, path));
        }
      }
    };
    walk(join(ROOT, "src"));
    walk(join(ROOT, "app"));
    // icon.tsx, and the types of its per-icon modules beside it.
    expect(importers.sort()).toEqual([
      "src/components/ui/icon.tsx",
      "src/components/ui/lucide-icons.d.ts",
    ]);
    const icon = read("src/components/ui/icon.tsx");
    expect(icon).not.toMatch(/vector-icons|Feather"/);
    // One module per icon (bundle line of the Tech Lead): never a value import of the
    // package root or of its "./icons" barrel, which bring all 1 700 icons.
    expect(icon).not.toMatch(
      /^import (?!type )[^;]*from "lucide-react-native(\/icons)?";/m,
    );
    expect(
      icon.match(
        /from "lucide-react-native\/dist\/esm\/icons\/[a-z0-9-]+\.mjs";/g,
      ),
    ).toHaveLength(new Set(Object.values(MAP)).size);
  });

  it("every per-icon file icon.tsx imports exists in the ESM build the bundle reads", () => {
    // Jest reads the CommonJS twins (package.json moduleNameMapper); Metro reads the
    // .mjs files themselves. A file present in cjs/ and missing in esm/ would pass every
    // other test here and break the bundle, so read esm/ on disk (TL should-fix 1).
    const icon = read("src/components/ui/icon.tsx");
    const imports = [
      ...icon.matchAll(
        /^import (\w+) from "lucide-react-native\/(dist\/esm\/icons\/[a-z0-9-]+\.mjs)";$/gm,
      ),
    ].map(([, local, file]) => ({ local, file }));
    expect(imports).toHaveLength(new Set(Object.values(MAP)).size);
    const pkg = join(ROOT, "node_modules", "lucide-react-native");
    const broken = imports.filter(({ local, file }) => {
      const path = join(pkg, file);
      // The file's default export is the component the import names.
      return (
        !existsSync(path) ||
        !readFileSync(path, "utf8").includes(`export { ${local} as default };`)
      );
    });
    expect(broken).toEqual([]);
  });

  it("a meaning with a twin on the web has its own name (PO §11.1, Q-1 to Q-6)", () => {
    const tabBar = read("src/components/shell/floating-tab-bar.tsx");
    expect(tabBar).toContain('expenses: "receipt-euro"'); // tab Chi phí
    expect(tabBar.match(/planning: "square-kanban"/g)).toHaveLength(2); // both Kế hoạch
    expect(tabBar).toContain('index: "calendar"'); // the worker's Chấm công keeps Calendar
    const menu = read("src/components/shell/menu-sheet.tsx");
    for (const line of [
      'notes: "sticky-note"', // Ghi chú
      'icon: "badge-euro"', // Hoàn tiền
      'icon: "images"', // Ảnh & tài liệu
      'icon: "file-text"', // Báo giá & hóa đơn
      'settings: "settings"', // Cài đặt công trình → SlidersHorizontal (Q-7)
    ])
      expect(menu).toContain(line);
    expect(read("src/features/chat/chat-composer.tsx")).toContain(
      'name="image-plus"',
    );
    // The four back buttons take the back arrow; previous month and day keep the chevron.
    for (const file of [
      "src/components/ui/screen-header.tsx",
      "app/(app)/chat.tsx",
      "src/features/invoices/detail/invoice-detail-hero.tsx",
      "src/components/auth/phone-sign-in.tsx",
    ]) {
      expect(read(file)).toContain('name="arrow-left"');
      expect(read(file)).not.toContain('name="chevron-left"');
    }
    expect(read("src/components/ui/month-picker.tsx")).toContain(
      'name="chevron-left"',
    );
    expect(read("src/components/ui/calendar-sheet.tsx")).toContain(
      'name="chevron-left"',
    );
  });
});
