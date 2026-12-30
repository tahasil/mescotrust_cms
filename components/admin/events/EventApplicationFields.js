"use client";

import { Card, DatePicker, Form } from "antd";
import dayjs from "dayjs";

/**
 * Application deadline for student events, shared by Add Event and Edit Event.
 * The Register button then shows from publication until this date and time.
 */
export default function EventApplicationFields() {
  const form = Form.useFormInstance();
  const rsvpEnabled = Form.useWatch("rsvpEnabled", form);

  return (
    <Card title="Applications (student events)" size="small" style={{ marginBottom: 24 }}>
      <Form.Item
        name="applicationDeadline"
        label="Applications close (India time)"
        extra={
          rsvpEnabled
            ? "Not used while RSVP is on. RSVP has its own closing date."
            : "Visitors can apply with the Event / registration link until this date and time (India time), even before the event starts. Leave empty for normal events."
        }
      >
        <DatePicker
          showTime={{ format: "HH:mm", defaultValue: dayjs("23:59", "HH:mm") }}
          needConfirm={false}
          format="DD-MM-YYYY HH:mm"
          disabled={rsvpEnabled === true}
          placeholder="No deadline"
          style={{ width: "100%", maxWidth: 320 }}
        />
      </Form.Item>
    </Card>
  );
}
