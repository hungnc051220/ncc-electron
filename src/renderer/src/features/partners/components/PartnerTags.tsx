import type { PartnerCredential, PartnerEnvironment, PartnerStatus } from "@shared/types";
import { Tag } from "antd";
import {
  CREDENTIAL_STATE_COLOR,
  CREDENTIAL_STATE_LABEL,
  getCredentialState,
  PARTNER_ENVIRONMENT_COLOR,
  PARTNER_ENVIRONMENT_LABEL,
  PARTNER_STATUS_COLOR,
  PARTNER_STATUS_LABEL
} from "../partner.utils";

export const PartnerStatusTag = ({ status }: { status: PartnerStatus }) => (
  <Tag className="m-0!" color={PARTNER_STATUS_COLOR[status] ?? "default"}>
    {PARTNER_STATUS_LABEL[status] ?? status}
  </Tag>
);

/** Môi trường Partner API; `null` = máy chủ chưa cấu hình môi trường. */
export const PartnerEnvironmentTag = ({
  environment
}: {
  environment: PartnerEnvironment | null;
}) =>
  environment ? (
    <Tag className="m-0!" color={PARTNER_ENVIRONMENT_COLOR[environment]}>
      {PARTNER_ENVIRONMENT_LABEL[environment] ?? environment}
    </Tag>
  ) : (
    <Tag className="m-0!">Chưa cấu hình</Tag>
  );

export const CredentialStateTag = ({ credential }: { credential: PartnerCredential }) => {
  const state = getCredentialState(credential);
  return (
    <Tag className="m-0!" color={CREDENTIAL_STATE_COLOR[state]}>
      {CREDENTIAL_STATE_LABEL[state]}
    </Tag>
  );
};
