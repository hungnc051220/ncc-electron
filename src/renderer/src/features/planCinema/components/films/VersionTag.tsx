import { Tag } from "antd";

const VersionTag = ({ code }: { code?: string }) => (
  <Tag variant="filled" color={code === "3D" ? "purple" : undefined} className="m-0 text-xs">
    {code}
  </Tag>
);

export default VersionTag;
