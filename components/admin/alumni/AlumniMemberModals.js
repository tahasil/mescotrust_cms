"use client";

import { useEffect, useState } from "react";
import {
  Alert,
  AutoComplete,
  Avatar,
  Button,
  Checkbox,
  Col,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Space,
  Spin,
  Switch,
  message,
} from "antd";
import { UserOutlined } from "@ant-design/icons";
import { formatDateTime } from "@/lib/formatDate";
import { LIMITS, PROFILE_STATUS_LABELS } from "@/lib/alumni/alumniRules";
import { ExternalLink, StatusTag, alumniRequest, applyFieldErrors } from "@/components/admin/alumni/alumniAdminShared";
import { useAskBeforeClose } from "@/components/admin/forms/useAskBeforeClose";

const yesNo = (value) => (value ? "Yes" : "No");
const orDash = (value) => (value === 0 || value ? value : "-");

/** Everything MESCO holds about one member, including private fields. */
export function AlumniMemberViewModal({ memberId, open, version = 0, onClose, renderActions }) {
  const [item, setItem] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !memberId) return undefined;
    let active = true;
    setLoading(true);
    alumniRequest(`/api/admin/alumni/profiles/${memberId}`, { fallbackError: "Couldn't load this member." })
      .then((data) => {
        if (active) setItem(data?.item || null);
      })
      .catch((err) => {
        if (active) message.error(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, memberId, version]);

  useEffect(() => {
    if (!open) setItem(null);
  }, [open]);

  const actions = item && renderActions ? renderActions(item) : null;

  return (
    <Modal
      open={open}
      title={item ? item.fullName : "Alumni member"}
      onCancel={onClose}
      width={820}
      footer={
        <Space wrap style={{ justifyContent: "flex-end", width: "100%" }}>
          {actions}
          <Button onClick={onClose}>Close</Button>
        </Space>
      }
    >
      {loading && !item ? (
        <div style={{ padding: 40, textAlign: "center" }}>
          <Spin />
        </div>
      ) : item ? (
        <>
          <Space align="center" size={16} style={{ marginBottom: 16 }}>
            <Avatar size={72} src={item.photoUrl || undefined} icon={<UserOutlined />} />
            <div>
              <div style={{ fontSize: 18, fontWeight: 600 }}>{item.fullName}</div>
              <div style={{ color: "#666" }}>
                {[item.jobTitle, item.organisation].filter(Boolean).join(", ") || item.profession}
              </div>
              <div style={{ marginTop: 6 }}>
                <StatusTag status={item.status} labels={PROFILE_STATUS_LABELS} />
                {item.featured ? <span style={{ color: "#a36b00" }}>In the Showcase</span> : null}
              </div>
            </div>
          </Space>

          {item.status === "rejected" && item.rejectionReason ? (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 16 }}
              message="Reason given when not approved"
              description={<div style={{ whiteSpace: "pre-wrap" }}>{item.rejectionReason}</div>}
            />
          ) : null}

          <Descriptions bordered size="small" column={{ xs: 1, sm: 2, md: 2, lg: 2, xl: 2, xxl: 2 }}>
            <Descriptions.Item label="Email (private)">
              <a href={`mailto:${item.email}`}>{item.email}</a>
            </Descriptions.Item>
            <Descriptions.Item label="Phone (private)">
              {item.phone ? <a href={`tel:${item.phone}`}>{item.phone}</a> : "-"}
            </Descriptions.Item>
            <Descriptions.Item label="School, college or programme">{orDash(item.institution)}</Descriptions.Item>
            <Descriptions.Item label="Year finished">{orDash(item.batchYear)}</Descriptions.Item>
            <Descriptions.Item label="Course">{orDash(item.course)}</Descriptions.Item>
            <Descriptions.Item label="Profession">{orDash(item.profession)}</Descriptions.Item>
            <Descriptions.Item label="Job title">{orDash(item.jobTitle)}</Descriptions.Item>
            <Descriptions.Item label="Organisation">{orDash(item.organisation)}</Descriptions.Item>
            <Descriptions.Item label="Country">{orDash(item.country)}</Descriptions.Item>
            <Descriptions.Item label="City">{orDash(item.city)}</Descriptions.Item>
            <Descriptions.Item label="LinkedIn" span={2}>
              {item.linkedinUrl ? <ExternalLink href={item.linkedinUrl}>{item.linkedinUrl}</ExternalLink> : "-"}
            </Descriptions.Item>
            <Descriptions.Item label="About them" span={2}>
              <div style={{ whiteSpace: "pre-wrap" }}>{orDash(item.bio)}</div>
            </Descriptions.Item>
            <Descriptions.Item label="Listed in the directory">{yesNo(item.showInDirectory)}</Descriptions.Item>
            <Descriptions.Item label="Email shown to signed-in alumni">{yesNo(item.showEmailToMembers)}</Descriptions.Item>
            <Descriptions.Item label="In the Showcase">{yesNo(item.featured)}</Descriptions.Item>
            <Descriptions.Item label="Showcase order">{item.featured ? item.featuredOrder : "-"}</Descriptions.Item>
            {item.featured ? (
              <Descriptions.Item label="Showcase quote" span={2}>
                <div style={{ whiteSpace: "pre-wrap" }}>{orDash(item.featuredQuote)}</div>
              </Descriptions.Item>
            ) : null}
            <Descriptions.Item label="Posts written">{item.postCount ?? "-"}</Descriptions.Item>
            <Descriptions.Item label="Agreed to be listed on">{item.consentAt ? formatDateTime(item.consentAt) : "-"}</Descriptions.Item>
            <Descriptions.Item label="Joined">{item.submittedAt ? formatDateTime(item.submittedAt) : "-"}</Descriptions.Item>
            <Descriptions.Item label="Last signed in">{item.lastSignInAt ? formatDateTime(item.lastSignInAt) : "Never"}</Descriptions.Item>
            <Descriptions.Item label="Last reviewed">
              {item.reviewedAt ? `${formatDateTime(item.reviewedAt)}${item.reviewedBy ? ` by ${item.reviewedBy}` : ""}` : "-"}
            </Descriptions.Item>
            <Descriptions.Item label="Public profile">
              {item.status === "approved" && item.slug ? (
                <ExternalLink href={`/alumni/profile/${item.slug}`}>Open their profile</ExternalLink>
              ) : (
                "Only approved members have a public profile"
              )}
            </Descriptions.Item>
            <Descriptions.Item label="Notes for MESCO staff" span={2}>
              <div style={{ whiteSpace: "pre-wrap" }}>{orDash(item.adminNotes)}</div>
            </Descriptions.Item>
          </Descriptions>
        </>
      ) : null}
    </Modal>
  );
}

function profileFormValues(item) {
  return {
    fullName: item.fullName,
    email: item.email,
    phone: item.phone,
    institution: item.institution || undefined,
    batchYear: item.batchYear ?? undefined,
    course: item.course,
    country: item.country || undefined,
    city: item.city,
    profession: item.profession || undefined,
    jobTitle: item.jobTitle,
    organisation: item.organisation,
    bio: item.bio,
    linkedinUrl: item.linkedinUrl,
    showInDirectory: item.showInDirectory !== false,
    showEmailToMembers: item.showEmailToMembers === true,
  };
}

const toOptions = (list) => (Array.isArray(list) ? list : []).map((value) => ({ value: String(value), label: String(value) }));

/** Edits a member's details and email. Institution, profession and country are picked from the lists. */
export function AlumniMemberEditModal({ item, open, options, onClose, onSaved }) {
  const ask = useAskBeforeClose(open);
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    if (open) setFormError("");
  }, [open]);

  const fixedInstitutions = Array.isArray(options?.settingsInstitutions) && options.settingsInstitutions.length > 0;
  const institutionOptions = toOptions(fixedInstitutions ? options.settingsInstitutions : options?.institutions);
  const professionList =
    Array.isArray(options?.settingsProfessions) && options.settingsProfessions.length
      ? options.settingsProfessions
      : options?.professions;
  const professionOptions = toOptions(professionList);
  const countryOptions = toOptions(options?.countries);
  const minYear = options?.minBatchYear || 1940;
  const maxYear = options?.maxBatchYear || new Date().getFullYear() + 6;

  const handleSave = async () => {
    let values;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      const data = await alumniRequest(`/api/admin/alumni/profiles/${item.id}`, {
        method: "PUT",
        body: { fields: values },
        fallbackError: "Couldn't save the changes.",
      });
      message.success("Changes saved");
      onSaved?.(data.item);
    } catch (err) {
      message.error(err.message);
      setFormError(err.message);
      applyFieldErrors(form, err.fieldErrors);
    } finally {
      setSaving(false);
    }
  };

  const filterOption = (input, option) => String(option?.label || "").toLowerCase().includes(input.toLowerCase());

  return (
    <Modal
      open={open}
      title={item ? `Edit ${item.fullName}` : "Edit member"}
      okText="Save changes"
      onOk={handleSave}
      okButtonProps={{ loading: saving }}
      onCancel={ask.before(onClose)}
      width={820}
      destroyOnHidden
    >
      {item ? (
        <div {...ask.watch}>
          <Form form={form} layout="vertical" initialValues={profileFormValues(item)} key={item.id}>
            {formError ? <Alert type="error" showIcon message={formError} style={{ marginBottom: 16 }} /> : null}
            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item name="fullName" label="Full name" rules={[{ required: true, message: "Enter their full name." }]}>
                  <Input maxLength={LIMITS.fullName} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name="email"
                  label="Email"
                  extra="They sign in with this email. Never shown publicly unless they choose to share it with other alumni."
                  rules={[
                    { required: true, message: "Enter their email." },
                    { type: "email", message: "Enter a valid email." },
                  ]}
                >
                  <Input maxLength={254} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name="phone" label="Phone" extra="Only MESCO staff see this.">
                  <Input maxLength={LIMITS.phone} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name="institution"
                  label="School, college or programme"
                  rules={[{ required: true, message: "Choose their school, college or programme." }]}
                >
                  {fixedInstitutions ? (
                    <Select showSearch options={institutionOptions} filterOption={filterOption} placeholder="Choose one" />
                  ) : (
                    <AutoComplete
                      options={institutionOptions}
                      filterOption={filterOption}
                      maxLength={LIMITS.institution}
                      placeholder="Type or pick one"
                    />
                  )}
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name="batchYear"
                  label="Year finished"
                  rules={[{ required: true, message: `Enter the year they finished (${minYear} to ${maxYear}).` }]}
                >
                  <InputNumber min={minYear} max={maxYear} precision={0} style={{ width: "100%" }} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name="course" label="Course">
                  <Input maxLength={LIMITS.course} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name="country" label="Country" rules={[{ required: true, message: "Choose their country." }]}>
                  <Select showSearch options={countryOptions} filterOption={filterOption} placeholder="Choose a country" />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name="city" label="City">
                  <Input maxLength={LIMITS.city} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name="profession" label="Profession" rules={[{ required: true, message: "Choose their field of work." }]}>
                  <Select showSearch options={professionOptions} filterOption={filterOption} placeholder="Choose one" />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name="jobTitle" label="Job title">
                  <Input maxLength={LIMITS.jobTitle} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name="organisation" label="Organisation">
                  <Input maxLength={LIMITS.organisation} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name="linkedinUrl" label="LinkedIn link">
                  <Input maxLength={LIMITS.url} placeholder="linkedin.com/in/..." />
                </Form.Item>
              </Col>
              <Col xs={24}>
                <Form.Item name="bio" label="About them">
                  <Input.TextArea rows={4} maxLength={LIMITS.bio} showCount />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name="showInDirectory" label="Show in the alumni directory" valuePropName="checked">
                  <Switch />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name="showEmailToMembers" label="Show their email to signed-in alumni" valuePropName="checked">
                  <Switch />
                </Form.Item>
              </Col>
            </Row>
          </Form>
        </div>
      ) : null}
    </Modal>
  );
}

/** Showcase (featured, quote, order) and staff notes, saved separately from the profile. */
export function AlumniMemberShowcaseModal({ item, open, onClose, onSaved }) {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const featured = Form.useWatch("featured", form);
  const canFeature = item?.status === "approved";

  const handleSave = async () => {
    const values = form.getFieldsValue();
    setSaving(true);
    try {
      const data = await alumniRequest(`/api/admin/alumni/profiles/${item.id}`, {
        method: "PUT",
        body: {
          featured: canFeature ? values.featured === true : false,
          featuredQuote: values.featuredQuote || "",
          featuredOrder: Number(values.featuredOrder) || 0,
          adminNotes: values.adminNotes || "",
        },
        fallbackError: "Couldn't save the changes.",
      });
      message.success("Changes saved");
      onSaved?.(data.item);
    } catch (err) {
      message.error(err.message);
      applyFieldErrors(form, err.fieldErrors);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={item ? `Showcase and notes: ${item.fullName}` : "Showcase and notes"}
      okText="Save"
      onOk={handleSave}
      okButtonProps={{ loading: saving }}
      onCancel={onClose}
      width={640}
      destroyOnHidden
    >
      {item ? (
        <Form
          form={form}
          layout="vertical"
          key={item.id}
          initialValues={{
            featured: item.featured,
            featuredQuote: item.featuredQuote,
            featuredOrder: item.featuredOrder,
            adminNotes: item.adminNotes,
          }}
        >
          <Form.Item
            name="featured"
            label="Show in the Showcase section"
            valuePropName="checked"
            extra={
              canFeature
                ? "The Showcase is a public section of featured alumni."
                : "Only approved members can be shown in the Showcase."
            }
          >
            <Switch disabled={!canFeature} />
          </Form.Item>
          {/* Hidden rather than removed, so un-ticking the switch keeps the quote and order. */}
          <Form.Item
            name="featuredQuote"
            label="Showcase quote"
            extra="A short line shown with their photo."
            hidden={!(featured && canFeature)}
          >
            <Input.TextArea rows={3} maxLength={LIMITS.featuredQuote} showCount />
          </Form.Item>
          <Form.Item name="featuredOrder" label="Order" extra="Lower numbers show first." hidden={!(featured && canFeature)}>
            <InputNumber min={0} max={9999} precision={0} style={{ width: 160 }} />
          </Form.Item>
          <Form.Item name="adminNotes" label="Notes for MESCO staff" extra="Only staff see these notes. The member never does.">
            <Input.TextArea rows={5} maxLength={LIMITS.adminNotes} showCount />
          </Form.Item>
        </Form>
      ) : null}
    </Modal>
  );
}

/** Permanent delete, only for archived members. Needs a tick before the button works. */
export function AlumniMemberDeleteModal({ item, open, onClose, onDeleted }) {
  const [understood, setUnderstood] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (open) setUnderstood(false);
  }, [open]);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const data = await alumniRequest(`/api/admin/alumni/profiles/${item.id}`, {
        method: "DELETE",
        fallbackError: "Couldn't delete this member.",
      });
      const posts = Number(data?.deletedPosts) || 0;
      message.success(
        posts ? `Deleted permanently, with ${posts} ${posts === 1 ? "post" : "posts"}` : "Deleted permanently",
      );
      onDeleted?.(item);
    } catch (err) {
      message.error(err.message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal
      open={open}
      title={item ? `Delete ${item.fullName} permanently?` : "Delete permanently?"}
      okText="Delete permanently"
      okButtonProps={{ danger: true, disabled: !understood, loading: deleting }}
      onOk={handleDelete}
      onCancel={onClose}
      destroyOnHidden
    >
      <p>
        This removes the member completely: their details, their photo, every post they wrote (with the replies on those
        posts) and their replies on other posts.
      </p>
      <p>
        <strong>This can't be undone.</strong> Use it only when someone asks to be removed. Archiving is enough in every
        other case.
      </p>
      <Checkbox checked={understood} onChange={(event) => setUnderstood(event.target.checked)}>
        I understand this deletes everything and can't be undone
      </Checkbox>
    </Modal>
  );
}

