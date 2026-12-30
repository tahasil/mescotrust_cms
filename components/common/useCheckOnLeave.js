"use client";

import { useCallback, useEffect, useRef } from "react";

// While a mouse button or finger is down, checks wait until the click is over.
// An error that appears in the middle of a click moves the page, and the
// button being pressed can slip out from under the pointer.
let pressing = false;
const waiting = new Set();

function onPress() {
  pressing = true;
}

function onRelease() {
  pressing = false;
  window.setTimeout(() => {
    const checks = [...waiting];
    waiting.clear();
    checks.forEach((check) => check());
  }, 0);
}

// Pressing the button with mistakes left takes the visitor to the first one: on
// a phone it's usually far above the button. The messages need a moment to
// appear, and a form that has already moved the focus itself is left alone.
function onSubmit(event) {
  const form = event.target;
  window.setTimeout(() => {
    const active = document.activeElement;
    if (active && active !== document.body && active !== event.submitter) return;
    const wrong = form.querySelector('[aria-invalid="true"]');
    if (!wrong) return;
    const field = wrong.matches("input, select, textarea, button, [tabindex]")
      ? wrong
      : wrong.querySelector("input, select, textarea, button") || wrong;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    field.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    field.focus({ preventScroll: true });
  }, 100);
}

let listening = false;
function listen() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("pointerdown", onPress, true);
  window.addEventListener("pointerup", onRelease, true);
  window.addEventListener("pointercancel", onRelease, true);
  window.addEventListener("submit", onSubmit, true);
}

const fieldName = (field) => field?.closest?.("[data-check]")?.dataset.check || field?.name || "";

/**
 * Checks a field as soon as the visitor leaves it, so a mistake shows before
 * the button is pressed. Every public form uses this (antd forms use
 * `antdCheckOnLeave` below). Put the returned handler on the <form>:
 *
 *   const checkOnLeave = useCheckOnLeave((name) => getErrors()[name] || "", showIn(setErrors));
 *   <form onBlur={checkOnLeave}>
 *
 * `check(name, field)` returns the message, "" when the field is fine, or
 * undefined to leave things as they are. The name is the field's `name`, or
 * the `data-check` of an element around it. The form's own onChange takes an
 * error away while it's being corrected.
 */
export default function useCheckOnLeave(check, show) {
  const latest = useRef({ check, show });
  latest.current = { check, show };

  useEffect(listen, []);

  return useCallback((event) => {
    const field = event.target;
    const name = fieldName(field);
    if (!name || field.disabled || field.readOnly) return;
    // Switching to another tab or app isn't leaving the field.
    if (document.activeElement === field) return;
    // Nor is moving between the options of one question.
    if (event.relatedTarget && fieldName(event.relatedTarget) === name) return;

    const run = () => {
      if (!field.isConnected) return;
      const message = latest.current.check(name, field);
      if (message !== undefined) latest.current.show(name, message);
    };
    if (pressing) waiting.add(run);
    else run();
  }, []);
}

/** Puts one field's message into an `{ [name]: message }` state. */
export const showIn = (setErrors) => (name, message) =>
  setErrors((previous) =>
    (previous[name] || "") === message ? previous : { ...previous, [name]: message },
  );

/**
 * The same behaviour for an antd <Form>: `<Form {...antdCheckOnLeave(form)}>`.
 * antd checks on every keystroke by default, which calls an email wrong at its
 * first letter and says nothing about a required field left empty.
 */
export function antdCheckOnLeave(form) {
  listen();
  return {
    validateTrigger: "onBlur",
    onValuesChange: (changed) => {
      const fixed = Object.keys(changed).filter((name) => form.getFieldError(name).length > 0);
      if (fixed.length) form.setFields(fixed.map((name) => ({ name, errors: [] })));
    },
  };
}
