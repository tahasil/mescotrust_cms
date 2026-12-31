"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, Button, Checkbox, Col, Divider, Form, Input, Radio, Row, Spin, Switch, message } from "antd";
import { SaveOutlined } from "@ant-design/icons";
import { DEFAULT_PROFESSIONS, LIMITS, POST_TYPES, VISIBILITY_OPTIONS } from "@/lib/alumni/alumniRules";
import { alumniRequest, applyFieldErrors } from "@/components/admin/alumni/alumniAdminShared";

const MEMBER_POST_TYPE_OPTIONS = [
  { value: "job", label: "Jobs" },
  { value: "story", label: "Stories" },
  { value: "community", label: "Community" },
  { value: "meetup", label: "Meetups" },
].filter((option) => POST_TYPES.includes(option.value));

const toLines = (list) => (Array.isArray(list) ? list.join("\n") : "");
const fromLines = (text) =>
  String(text || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

function toFormValues(settings = {}) {
  return {
    registrationOpen: settings.registrationOpen !== false,
    institutions: toLines(settings.institutions),
    professions: toLines(settings.professions),
    directoryVisibility: settings.directoryVisibility || "public",
    boardVisibility: settings.boardVisibility || "members",
    postsNeedApproval: settings.postsNeedApproval !== false,
    repliesNeedApproval: settings.repliesNeedApproval === true,
    memberPostTypes: Array.isArray(settings.memberPostTypes) ? settings.memberPostTypes : [],
    meetupEventTag: settings.meetupEventTag || "",
    notifyEmail: settings.notifyEmail || "",
    portalPath: settings.portalPath || "/alumni",
  };
}

export default function AlumniSettingsTab({ can }) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [defaultProfessions, setDefaultProfessions] = useState([...DEFAULT_PROFESSIONS]);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const data = await alumniRequest("/api/admin/alumni/settings", { fallbackError: "Couldn't load the alumni settings." });
      form.setFieldsValue(toFormValues(data.settings));
      if (Array.isArray(data?.defaults?.professions) && data.defaults.professions.length) {
        setDefaultProfessions(data.defaults.professions);
      }
    } catch (err) {
      setLoadError(err.message);
      message.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [form]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async (values) => {
    setSaving(true);
    try {
      const data = await alumniRequest("/api/admin/alumni/settings", {
        method: "PUT",
        body: {
          ...values,
          institutions: fromLines(values.institutions),
          professions: fromLines(values.professions),
          meetupEventTag: String(values.meetupEventTag || "").trim(),
          notifyEmail: String(values.notifyEmail || "").trim(),
          portalPath: String(values.portalPath || "").trim(),
        },
        fallbackError: "Couldn't save the alumni settings.",
      });
      // Show what was actually saved (lists are cleaned, an invalid path falls back to /alumni).
      form.setFieldsValue(toFormValues(data.settings));
      message.success("Settings saved");
    } catch (err) {
      message.error(err.message);
      applyFieldErrors(form, err.fieldErrors);
    } finally {
      setSaving(false);
    }
  };

  const readOnly = !can.settings;

  return (
    <Spin spinning={loading}>
      {loadError ? <Alert type="error" showIcon message={loadError} style={{ marginBottom: 16 }} /> : null}
      <Form form={form} layout="vertical" onFinish={handleSave} disabled={readOnly || loading || Boolean(loadError)} style={{ maxWidth: 860 }}>
        <Divider orientation="left" orientationMargin={0}>
          Joining
        </Divider>
        <Form.Item
          name="registrationOpen"
          label="Let new alumni join"
          valuePropName="checked"
          extra="When this is off, the join form is closed. Members who already joined can still sign in."
        >
          <Switch />
        </Form.Item>
        <Row gutter={24}>
          <Col xs={24} md={12}>
            <Form.Item
              name="institutions"
              label="Schools, colleges and programmes"
              extra="One per line. People pick from this list when they join. Leave empty to let people type their school or programme."
            >
              <Input.TextArea rows={8} placeholder={"MESCO School\nMESCO Junior College"} />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item
              name="professions"
              label="Professions"
              extra={
                <span>
                  One per line. People pick their field of work from this list.{" "}
                  <Button
                    type="link"
                    size="small"
                    style={{ padding: 0, height: "auto" }}
                    onClick={() => form.setFieldsValue({ professions: toLines(defaultProfessions) })}
                  >
                    Reset to the default list
                  </Button>
                </span>
              }
            >
              <Input.TextArea rows={8} />
            </Form.Item>
          </Col>
        </Row>
        <div style={{ color: "#888", fontSize: 12, marginTop: -8, marginBottom: 16 }}>
          Up to {LIMITS.listLength} items in each list, {LIMITS.listItem} characters each.
        </div>

        <Divider orientation="left" orientationMargin={0}>
          Who can see what
        </Divider>
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="Stories and the Showcase are always public, so they can be shared."
        />
        <Row gutter={24}>
          <Col xs={24} md={12}>
            <Form.Item name="directoryVisibility" label="Alumni directory">
              <Radio.Group options={VISIBILITY_OPTIONS} />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="boardVisibility" label="Jobs, community posts and meetups">
              <Radio.Group options={VISIBILITY_OPTIONS} />
            </Form.Item>
          </Col>
        </Row>

        <Divider orientation="left" orientationMargin={0}>
          Posts and replies
        </Divider>
        <Form.Item
          name="memberPostTypes"
          label="What members can post"
          extra="MESCO staff can always post every kind from the Posts tab."
        >
          <Checkbox.Group options={MEMBER_POST_TYPE_OPTIONS} />
        </Form.Item>
        <Row gutter={24}>
          <Col xs={24} md={12}>
            <Form.Item
              name="postsNeedApproval"
              label="Posts need approval"
              valuePropName="checked"
              extra="When on, members' posts wait in the Posts tab until someone publishes them."
            >
              <Switch />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item
              name="repliesNeedApproval"
              label="Replies need approval"
              valuePropName="checked"
              extra="When off, replies show straight away. You can still hide any reply."
            >
              <Switch />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item
          name="meetupEventTag"
          label="Event tag for meetups"
          extra="Events with this tag show under Meetups."
          style={{ maxWidth: 360 }}
        >
          <Input maxLength={LIMITS.tag} placeholder="alumni" />
        </Form.Item>

        <Divider orientation="left" orientationMargin={0}>
          Emails and links
        </Divider>
        <Form.Item
          name="notifyEmail"
          label="Email for new members and posts"
          extra="Email for new members and posts waiting for approval. Leave empty to use the main admin email."
          rules={[{ type: "email", message: "Enter a valid email, or leave it empty." }]}
          style={{ maxWidth: 480 }}
        >
          <Input maxLength={254} placeholder="alumni@example.org" />
        </Form.Item>
        <Form.Item
          name="portalPath"
          label="Alumni page"
          extra="The page where you placed the Alumni Directory, e.g. /alumni. Used in emails and back links."
          rules={[{ pattern: /^\/[a-z0-9/_-]*$/i, message: "Start with / and use only letters, numbers, - and _." }]}
          style={{ maxWidth: 480 }}
        >
          <Input placeholder="/alumni" />
        </Form.Item>

        {readOnly ? null : (
          <Button type="primary" htmlType="submit" icon={<SaveOutlined />} loading={saving} disabled={loading || Boolean(loadError)}>
            Save settings
          </Button>
        )}
      </Form>
    </Spin>
  );
}
