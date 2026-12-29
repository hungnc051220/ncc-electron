import "./preview.css";
import { createRoot } from "react-dom/client";
import FrameApp from "./FrameApp";
import ShellApp from "./ShellApp";

// Bản nhúng (link claude.ai) tách màn hình ra file riêng và đánh dấu bằng data-frame thay cho ?frame=1.
const isFrame =
  "frame" in document.documentElement.dataset ||
  new URLSearchParams(window.location.search).has("frame");
createRoot(document.getElementById("root")!).render(isFrame ? <FrameApp /> : <ShellApp />);
