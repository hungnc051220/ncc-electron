import { StyleProvider } from "@ant-design/cssinjs";
import { Provider as MotionProvider } from "@rc-component/motion";
import { App, ConfigProvider, theme as antdTheme } from "antd";
import viVN from "antd/locale/vi_VN";
import "dayjs/locale/vi";
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import quarterOfYear from "dayjs/plugin/quarterOfYear";
import { useThemeStore } from "@renderer/store/theme.store";
import { ThemeSync } from "@renderer/components/ThemeSync";
import { useDevToolsOpened } from "@renderer/hooks/useDevToolsOpened";

dayjs.locale("vi");
dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(quarterOfYear);
dayjs.tz.setDefault("Asia/Ho_Chi_Minh");

const AntdProvider = ({ children }: { children: React.ReactNode }) => {
  const { theme } = useThemeStore();
  // DevTools mở: tắt animation của antd để popup không kẹt ở trạng thái chuyển động (xem useDevToolsOpened).
  // Dùng MotionProvider luôn có mặt (không dùng token `motion`): antd chỉ bọc thêm provider ở lần đầu token này là
  // `false`, cây đổi cấu trúc và cả app bị mount lại (mất dữ liệu đang nhập).
  const isDevToolsOpened = useDevToolsOpened();

  const isDark = theme === "dark";
  // Nền app khai báo riêng, không ghi đè token `colorBgLayout`: antd dùng token này làm nền rãnh
  // Segmented, đặt trắng sẽ làm rãnh trùng màu nền và biến mất.
  const appBg = isDark ? "#000000" : "#FFFFFF";

  return (
    <StyleProvider layer>
      <ConfigProvider
        locale={viVN}
        modal={{
          mask: {
            blur: true
          }
        }}
        theme={{
          token: {
            colorPrimary: "#464FB4",
            fontFamily: "Inter, system-ui, sans-serif",
            ...(isDark && {
              colorBgContainer: "#141414"
            })
          },
          components: {
            Layout: {
              bodyBg: appBg,
              footerBg: appBg
            },
            Table: {
              rowHoverBg: isDark ? "#252640" : "#EEEEF8"
            }
          },
          algorithm: isDark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm
        }}
      >
        <ThemeSync appBg={appBg} />
        <MotionProvider motion={isDevToolsOpened ? false : undefined}>
          <App>{children}</App>
        </MotionProvider>
      </ConfigProvider>
    </StyleProvider>
  );
};

export default AntdProvider;
