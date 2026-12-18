// One module per icon, not the package root: Metro does not tree-shake, and the root (or its
// "./icons" entry, also a barrel) puts all 1 700 Lucide icons in the bundle. Measured on the
// Expo export of d70c87c (S3-MOB-17, `sprint-4/dev/ma.md` Wave 2): iOS bundle +1.60 MB with
// the root import, −0.16 MB with these 60 files; web gzip +51 kB and −123 kB. The files are
// outside the package's "exports" map: the version is pinned exactly, the types come from
// `lucide-icons.d.ts`, Jest maps them to the package's CommonJS build (package.json).
import ArrowLeft from "lucide-react-native/dist/esm/icons/arrow-left.mjs";
import BadgeEuro from "lucide-react-native/dist/esm/icons/badge-euro.mjs";
import Ban from "lucide-react-native/dist/esm/icons/ban.mjs";
import Bell from "lucide-react-native/dist/esm/icons/bell.mjs";
import Calculator from "lucide-react-native/dist/esm/icons/calculator.mjs";
import Calendar from "lucide-react-native/dist/esm/icons/calendar.mjs";
import CalendarPlus from "lucide-react-native/dist/esm/icons/calendar-plus.mjs";
import Camera from "lucide-react-native/dist/esm/icons/camera.mjs";
import Check from "lucide-react-native/dist/esm/icons/check.mjs";
import ChevronDown from "lucide-react-native/dist/esm/icons/chevron-down.mjs";
import ChevronLeft from "lucide-react-native/dist/esm/icons/chevron-left.mjs";
import ChevronRight from "lucide-react-native/dist/esm/icons/chevron-right.mjs";
import CircleAlert from "lucide-react-native/dist/esm/icons/circle-alert.mjs";
import CircleDashed from "lucide-react-native/dist/esm/icons/circle-dashed.mjs";
import CircleQuestionMark from "lucide-react-native/dist/esm/icons/circle-question-mark.mjs";
import Cloud from "lucide-react-native/dist/esm/icons/cloud.mjs";
import CloudDrizzle from "lucide-react-native/dist/esm/icons/cloud-drizzle.mjs";
import CloudLightning from "lucide-react-native/dist/esm/icons/cloud-lightning.mjs";
import CloudOff from "lucide-react-native/dist/esm/icons/cloud-off.mjs";
import CloudRain from "lucide-react-native/dist/esm/icons/cloud-rain.mjs";
import CloudSnow from "lucide-react-native/dist/esm/icons/cloud-snow.mjs";
import Contrast from "lucide-react-native/dist/esm/icons/contrast.mjs";
import CreditCard from "lucide-react-native/dist/esm/icons/credit-card.mjs";
import Download from "lucide-react-native/dist/esm/icons/download.mjs";
import Ellipsis from "lucide-react-native/dist/esm/icons/ellipsis.mjs";
import EllipsisVertical from "lucide-react-native/dist/esm/icons/ellipsis-vertical.mjs";
import FileText from "lucide-react-native/dist/esm/icons/file-text.mjs";
import HardHat from "lucide-react-native/dist/esm/icons/hard-hat.mjs";
import Hourglass from "lucide-react-native/dist/esm/icons/hourglass.mjs";
import House from "lucide-react-native/dist/esm/icons/house.mjs";
import Image from "lucide-react-native/dist/esm/icons/image.mjs";
import ImagePlus from "lucide-react-native/dist/esm/icons/image-plus.mjs";
import Images from "lucide-react-native/dist/esm/icons/images.mjs";
import Info from "lucide-react-native/dist/esm/icons/info.mjs";
import Library from "lucide-react-native/dist/esm/icons/library.mjs";
import Lock from "lucide-react-native/dist/esm/icons/lock.mjs";
import MapPin from "lucide-react-native/dist/esm/icons/map-pin.mjs";
import ListChecks from "lucide-react-native/dist/esm/icons/list-checks.mjs";
import Menu from "lucide-react-native/dist/esm/icons/menu.mjs";
import MessageCircle from "lucide-react-native/dist/esm/icons/message-circle.mjs";
import Mic from "lucide-react-native/dist/esm/icons/mic.mjs";
import Minus from "lucide-react-native/dist/esm/icons/minus.mjs";
import Package from "lucide-react-native/dist/esm/icons/package.mjs";
import Paperclip from "lucide-react-native/dist/esm/icons/paperclip.mjs";
import Pause from "lucide-react-native/dist/esm/icons/pause.mjs";
import Pencil from "lucide-react-native/dist/esm/icons/pencil.mjs";
import Play from "lucide-react-native/dist/esm/icons/play.mjs";
import Plus from "lucide-react-native/dist/esm/icons/plus.mjs";
import Printer from "lucide-react-native/dist/esm/icons/printer.mjs";
import ReceiptEuro from "lucide-react-native/dist/esm/icons/receipt-euro.mjs";
import RefreshCw from "lucide-react-native/dist/esm/icons/refresh-cw.mjs";
import RotateCcw from "lucide-react-native/dist/esm/icons/rotate-ccw.mjs";
import Ruler from "lucide-react-native/dist/esm/icons/ruler.mjs";
import Search from "lucide-react-native/dist/esm/icons/search.mjs";
import Send from "lucide-react-native/dist/esm/icons/send.mjs";
import Share from "lucide-react-native/dist/esm/icons/share.mjs";
import SlidersHorizontal from "lucide-react-native/dist/esm/icons/sliders-horizontal.mjs";
import SlidersVertical from "lucide-react-native/dist/esm/icons/sliders-vertical.mjs";
import Square from "lucide-react-native/dist/esm/icons/square.mjs";
import SquareCheckBig from "lucide-react-native/dist/esm/icons/square-check-big.mjs";
import SquareKanban from "lucide-react-native/dist/esm/icons/square-kanban.mjs";
import StickyNote from "lucide-react-native/dist/esm/icons/sticky-note.mjs";
import Sun from "lucide-react-native/dist/esm/icons/sun.mjs";
import Trash2 from "lucide-react-native/dist/esm/icons/trash-2.mjs";
import TriangleAlert from "lucide-react-native/dist/esm/icons/triangle-alert.mjs";
import User from "lucide-react-native/dist/esm/icons/user.mjs";
import UserPlus from "lucide-react-native/dist/esm/icons/user-plus.mjs";
import UserX from "lucide-react-native/dist/esm/icons/user-x.mjs";
import Wind from "lucide-react-native/dist/esm/icons/wind.mjs";
import Wrench from "lucide-react-native/dist/esm/icons/wrench.mjs";
import X from "lucide-react-native/dist/esm/icons/x.mjs";
import type { LucideIcon } from "lucide-react-native";
import { View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";

/**
 * Every name the app draws → one Lucide icon, at the web's Lucide version (S3-MOB-17).
 *
 * Rule (po §7.3): where the web shows the same tab, menu entry or action, the web's icon;
 * otherwise the Lucide icon with the picture the app had (Feather, which Lucide forked).
 * The names are the app's (Feather's names of before); a name that served two meanings gave
 * the meaning with a web twin a name of its own (PO §11.1, Q-1 to Q-6). The map and its
 * reasons, line by line: `sprint-4/dev/ma.md` §B. This file is the only one that knows the
 * icon set; a screen that needs a new icon asks for a name here.
 */
export const ICONS = {
  "alert-circle": CircleAlert,
  "alert-triangle": TriangleAlert,
  "arrow-left": ArrowLeft, // back: help sheet, screen headers, chat, invoice, sign-in (Q-5)
  "badge-euro": BadgeEuro, // menu "Hoàn tiền" (Q-4)
  ban: Ban, // weekly plan rating "Không làm", as the web
  bell: Bell,
  box: Package, // weekly plan reason "Thiếu vật tư", as the web ("package" is the library)
  calendar: Calendar, // worker tab "Chấm công" (Q-1)
  "calendar-plus": CalendarPlus, // weekly plan "Thêm ngày", as the web
  camera: Camera,
  check: Check,
  "check-square": SquareCheckBig, // today's picture; the Kế hoạch tabs use "square-kanban"
  "chevron-down": ChevronDown,
  "chevron-left": ChevronLeft, // previous month or day (Q-5)
  "chevron-right": ChevronRight,
  "circle-dashed": CircleDashed, // weekly plan: a task not rated yet
  clipboard: Calculator, // menu "Dự toán", as the web
  cloud: Cloud,
  "cloud-drizzle": CloudDrizzle,
  "cloud-lightning": CloudLightning,
  "cloud-off": CloudOff,
  "cloud-rain": CloudRain,
  "cloud-snow": CloudSnow,
  contrast: Contrast, // weekly plan rating "Tạm được", as the web
  "credit-card": CreditCard,
  download: Download,
  "edit-3": Pencil, // the "Sửa" action, as the web (Q-3)
  "file-text": FileText, // menu "Báo giá & hóa đơn" (Q-2)
  grid: Menu, // tab "Menu", as the web's phone navigation
  "help-circle": CircleQuestionMark,
  home: House,
  hourglass: Hourglass, // weekly plan reason "Chờ khách duyệt"
  image: Image, // a photo inside a message (Q-6)
  "image-plus": ImagePlus, // the chat's photo button, as the web (Q-6)
  images: Images, // menu "Ảnh & tài liệu" (Q-6)
  info: Info, // the (i) "Số này tính thế nào" and its note box (S3-MOB-13), as the web
  lock: Lock,
  "map-pin": MapPin,
  "list-checks": ListChecks, // weekly plan "Việc của tôi", the owner's checklist
  "message-circle": MessageCircle,
  mic: Mic,
  minus: Minus, // weekly plan: the quantity stepper
  "more-horizontal": Ellipsis,
  "more-vertical": EllipsisVertical,
  package: Library, // menu "Thư viện sản phẩm", as the web
  paperclip: Paperclip,
  pause: Pause,
  play: Play,
  plus: Plus,
  printer: Printer,
  "receipt-euro": ReceiptEuro, // tab "Chi phí" (Q-2)
  "refresh-cw": RefreshCw,
  "rotate-ccw": RotateCcw, // "Kích hoạt lại" (Q-4)
  ruler: Ruler, // weekly plan reason "Chờ bản vẽ"
  search: Search,
  send: Send,
  settings: SlidersHorizontal, // "Cài đặt công trình", the web's project settings (Q-7)
  share: Share,
  sliders: SlidersVertical, // "Đơn giá"
  square: Square,
  "square-kanban": SquareKanban, // tabs "Kế hoạch", manager and worker (Q-1)
  "sticky-note": StickyNote, // menu "Ghi chú" (Q-3)
  sun: Sun,
  tool: Wrench, // menu "Kho thiết bị"
  "trash-2": Trash2,
  user: User,
  "user-plus": UserPlus,
  "user-x": UserX, // weekly plan reason "Thiếu thợ"
  users: HardHat, // tab "Nhân công", as the web
  wind: Wind,
  x: X,
} as const satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

type Props = {
  name: IconName;
  size?: number;
  color: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/**
 * 24 px outline icon, stroke 2, in the colour the caller gives (a token), like the web's
 * `lucide-react`. Drawn with react-native-svg on the phones and on the Expo web export.
 */
export function Icon({ name, size = 24, color, style, testID }: Props) {
  const Glyph = ICONS[name] as LucideIcon | undefined;
  // A name from outside the map (a value the server sends, read through a record) draws
  // nothing rather than throwing inside a screen.
  if (!Glyph) return null;
  if (!testID) return <Glyph size={size} color={color} style={style} />;
  // Lucide turns `testID` into the web's `data-testid` only; a box of the icon's own size
  // carries it on the phones too (tests, device automation). Same size, same place.
  return (
    <View testID={testID} style={style}>
      <Glyph size={size} color={color} />
    </View>
  );
}
