const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");

function readFile(relativePath) {
  return fs.readFileSync(path.join(projectRoot, relativePath), "utf8");
}

/* Helper simulating the exact active opening calculation logic in CareersUpload */
function computeActiveOpenings(rawPositions) {
  const DUMMY_OR_GENERIC_ROLES = new Set([
    "general application",
    "general",
    "other",
    "others",
    "select",
    "select position",
    "select role",
    "none",
    "n/a",
    "--",
  ]);

  const INACTIVE_ROLE_PATTERNS = [
    /\(closed\)/i,
    /\[closed\]/i,
    /\(inactive\)/i,
    /\[inactive\]/i,
    /\(expired\)/i,
    /\[expired\]/i,
  ];

  let candidatePositions = [];
  if (Array.isArray(rawPositions)) {
    candidatePositions = rawPositions;
  } else if (typeof rawPositions === "string" && rawPositions.trim()) {
    candidatePositions = rawPositions.includes("\n")
      ? rawPositions.split("\n")
      : rawPositions.split(",");
  }

  const seenKeys = new Set();
  const activeOpenings = [];

  for (const candidate of candidatePositions) {
    if (!candidate) continue;
    let title = "";
    let value = "";

    if (typeof candidate === "object") {
      if (
        candidate.active === false ||
        candidate.isClosed ||
        candidate.isExpired ||
        candidate.status === "closed" ||
        candidate.status === "inactive" ||
        candidate.status === "expired" ||
        candidate.status === "draft"
      ) {
        continue;
      }
      title = String(candidate.title || candidate.name || "").trim();
      value = String(candidate.id || candidate._id || candidate.slug || candidate.value || title).trim();
    } else if (typeof candidate === "string") {
      title = candidate.trim();
      value = title;
    }

    if (!title) continue;
    if (INACTIVE_ROLE_PATTERNS.some((pat) => pat.test(title))) continue;
    if (DUMMY_OR_GENERIC_ROLES.has(title.toLowerCase())) continue;

    const dedupeKey = title.toLowerCase();
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    activeOpenings.push({
      label: title,
      value: value || title,
      title,
    });
  }

  return {
    activeOpenings,
    positionOptions: [
      ...activeOpenings.map((o) => ({ label: o.label, value: o.value })),
      { label: "Other", value: "Other" },
    ],
  };
}

/* Helper simulating the URL query parameter matching logic */
function resolveInitialSelection({ activeOpenings, searchParam }) {
  if (searchParam) {
    const cleanParam = searchParam.trim().toLowerCase();
    const matched = activeOpenings.find((o) => {
      const titleLower = o.title.toLowerCase();
      const valueLower = String(o.value).toLowerCase();
      const slugHyphen = titleLower.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
      const slugUnderscore = titleLower.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
      return (
        titleLower === cleanParam ||
        valueLower === cleanParam ||
        slugHyphen === cleanParam ||
        slugUnderscore === cleanParam
      );
    });

    if (matched) {
      return matched.value;
    } else {
      return undefined; // Invalid or expired -> leave empty
    }
  }

  // Single active opening -> automatically select
  if (activeOpenings.length === 1) {
    return activeOpenings[0].value;
  }

  // Multiple openings -> undefined
  return undefined;
}

test("1. Multiple active openings – eligible positions and Other are displayed, generic dummy filtered", () => {
  const raw = [
    "General Application",
    "Programme Coordinator",
    "Medical Officer",
    "Accounts Executive (Closed)",
    "Content & Communications Executive",
  ];
  const { activeOpenings, positionOptions } = computeActiveOpenings(raw);

  assert.equal(activeOpenings.length, 3);
  assert.deepEqual(
    activeOpenings.map((o) => o.label),
    ["Programme Coordinator", "Medical Officer", "Content & Communications Executive"]
  );

  // Excluded "General Application" and closed
  assert.equal(positionOptions.length, 4);
  assert.equal(positionOptions[positionOptions.length - 1].value, "Other");
});

test("2. One active opening – that opening is automatically selected as default value", () => {
  const raw = ["Programme Coordinator"];
  const { activeOpenings, positionOptions } = computeActiveOpenings(raw);

  assert.equal(activeOpenings.length, 1);
  assert.equal(positionOptions.length, 2);
  assert.equal(positionOptions[0].label, "Programme Coordinator");
  assert.equal(positionOptions[1].label, "Other");

  const selected = resolveInitialSelection({ activeOpenings, searchParam: null });
  assert.equal(selected, "Programme Coordinator");
});

test("3. No active openings – only Other is displayed", () => {
  const raw = [];
  const { activeOpenings, positionOptions } = computeActiveOpenings(raw);

  assert.equal(activeOpenings.length, 0);
  assert.equal(positionOptions.length, 1);
  assert.equal(positionOptions[0].label, "Other");
  assert.equal(positionOptions[0].value, "Other");
});

test("4. User arrives through a valid job-specific Apply link – correct position is preselected", () => {
  const raw = ["Programme Coordinator", "Medical Officer"];
  const { activeOpenings } = computeActiveOpenings(raw);

  // Test hyphen slug
  const selHyphen = resolveInitialSelection({ activeOpenings, searchParam: "programme-coordinator" });
  assert.equal(selHyphen, "Programme Coordinator");

  // Test underscore slug
  const selUnderscore = resolveInitialSelection({ activeOpenings, searchParam: "medical_officer" });
  assert.equal(selUnderscore, "Medical Officer");

  // Test exact case-insensitive title
  const selTitle = resolveInitialSelection({ activeOpenings, searchParam: "Programme coordinator" });
  assert.equal(selTitle, "Programme Coordinator");
});

test("5. User arrives with an invalid or expired job reference – invalid position is not selected", () => {
  const raw = ["Programme Coordinator", "Medical Officer"];
  const { activeOpenings } = computeActiveOpenings(raw);

  const selInvalid = resolveInitialSelection({ activeOpenings, searchParam: "expired_role_2024" });
  assert.equal(selInvalid, undefined, "Invalid role reference should not be selected");
});

test("6. Multiple active openings without job query param keeps selection empty", () => {
  const raw = ["Programme Coordinator", "Medical Officer", "Accounts Executive"];
  const { activeOpenings } = computeActiveOpenings(raw);

  const sel = resolveInitialSelection({ activeOpenings, searchParam: null });
  assert.equal(sel, undefined, "Multiple openings must let applicant choose without arbitrary preselection");
});

test("7. CareersUpload component contract defines conditional customPosition input with validation", () => {
  const source = readFile("components/site/CareersUpload/CareersUpload.js");

  // Dynamic openings computation
  assert.match(source, /compute|activeOpenings/i);
  assert.match(source, /DUMMY_OR_GENERIC_ROLES/);
  assert.match(source, /INACTIVE_ROLE_PATTERNS/);

  // Other option inclusion
  assert.match(source, /\{ label: "Other", value: "Other" \}/);

  // Watch for position "Other"
  assert.match(source, /Form\.useWatch\("position", form\)/);
  assert.match(source, /isOtherSelected = watchedPosition === "Other"/);

  // Clear custom position on switch away from Other
  assert.match(source, /form\.setFieldsValue\(\{ customPosition: undefined \}\)/);

  // Conditional input field and label
  assert.match(source, /name="customPosition"/);
  assert.match(source, /label="Specify Role \/ Position Name"/);
  assert.match(source, /placeholder="Enter the role or position you are interested in"/);
  assert.match(source, /Role \/ position name cannot be empty/);

  // Anchor and role event listener
  assert.match(source, /id="careers-application-form"/);
  assert.match(source, /careers-select-role/);
});

test("8. CareersUpload submission payload separates Other custom position vs active opening", () => {
  const source = readFile("components/site/CareersUpload/CareersUpload.js");

  assert.match(source, /payload\.append\("position", customPosition\)/);
  assert.match(source, /payload\.append\("customPosition", customPosition\)/);
  assert.match(source, /payload\.append\("positionCategory", "Other"\)/);
  assert.match(source, /payload\.append\("positionCategory", "ActiveOpening"\)/);
});

test("9. Backend API validates custom role when Other is selected and rejects invalid/expired active references", () => {
  const source = readFile("app/api/public/careers-upload/route.js");

  // Category and customPosition parsing
  assert.match(source, /formData\.get\("positionCategory"\)/);
  assert.match(source, /formData\.get\("customPosition"\)/);

  // Empty custom role check for Other
  assert.match(source, /Please specify the role or position name/);

  // Inactive / expired reject check
  assert.match(source, /The selected position is no longer accepting applications/);

  // Page active opening validation check
  assert.match(source, /The selected position is not currently accepting applications/);
});

test("10. CareerSubmission model persists positionCategory and customPosition safely", () => {
  const source = readFile("models/CareerSubmission.js");

  assert.match(source, /position:\s*\{\s*type:\s*String/);
  assert.match(source, /positionCategory:\s*\{\s*type:\s*String/);
  assert.match(source, /customPosition:\s*\{\s*type:\s*String/);
});

test("11. Admin Career Submissions page renders Other tag for custom position applications", () => {
  const source = readFile("app/admin/(authenticated)/career-submissions/page.js");

  // Table rendering
  assert.match(source, /r\?\.positionCategory === "Other"/);
  assert.match(source, /<Tag color="purple">Other<\/Tag>/);

  // Modal rendering
  assert.match(source, /viewItem\.positionCategory === "Other"/);
});

test("12. Careers job card Apply button links to application form with role selection event", () => {
  const source = readFile("components/site/Careers/Careers.js");

  assert.match(source, /#careers-application-form/);
  assert.match(source, /careers-select-role/);
});

test("13. Careers card hover animation is smooth and light without jerky padding shift", () => {
  const source = readFile("components/site/Careers/Careers.js");

  // Renders career-job-card instead of fable-row-link to prevent jerky global padding shift
  assert.match(source, /className="career-job-card"/);
  assert.doesNotMatch(source, /<JobCard className="fable-row-link"/);

  // Smooth translateY lift and subtle shadow on hover
  assert.match(source, /transform:\s*translateY\(-3px\)/);
  assert.match(source, /cubic-bezier\(0\.16,\s*1,\s*0\.3,\s*1\)/);
  assert.match(source, /padding-left:\s*32px/);
});

test("14. Careers EditForm cards are the openings: opening type select, optional external link, no positions dropdown", () => {
  const source = readFile("components/site/Careers/EditForm.js");

  assert.match(source, /import\s*\{[^}]*Select[^}]*\}\s*from\s*"antd"/);
  assert.match(source, /name=\{\[name, "openingType"\]\}/);
  assert.match(source, /\{ label: "Job", value: "job" \}/);
  assert.match(source, /\{ label: "Internship", value: "internship" \}/);
  assert.match(source, /External apply link \(optional\)/);
  assert.match(source, /careersShowInternshipOpenings/);
  // The old reverse link (cards picking from CareersUpload positions) is gone.
  assert.doesNotMatch(source, /Select position from Careers Upload/);
  assert.doesNotMatch(source, /\/api\/theme\/CareersUpload/);
  // Still page-aware so untyped cards on the Internships page become internships.
  assert.match(source, /allPageBlocks/);
  assert.match(source, /getDefaultOpeningKind/);
});

test("15. Frontend Apply button scrolls to CareersUpload form and preselects the configured role", () => {
  const careersSource = readFile("components/site/Careers/Careers.js");
  const uploadSource = readFile("components/site/CareersUpload/CareersUpload.js");

  // Careers dispatches the card title as targetRole with smooth scroll offset
  assert.match(careersSource, /detail:\s*\{\s*role:\s*targetRole/);
  assert.match(careersSource, /window\.scrollTo\(\{\s*top:\s*Math\.max\(0,\s*y\),\s*behavior:\s*"smooth"\s*\}\)/);

  // CareersUpload listens and selects the position in the Ant Design form
  assert.match(uploadSource, /window\.addEventListener\("careers-select-role"/);
  assert.match(uploadSource, /form\.setFieldsValue\(\{\s*position:\s*matched\.value\s*\}\)/);
});

/* ── NEW-03 / T3-10: one list of current openings (lib/careers/openings.js) ── */
const openings = require("../lib/careers/openings.js");

const careersPageLayout = [
  { baseComponent: "InnerPageHero", props: {} },
  {
    baseComponent: "Careers",
    props: {
      careersItems: [
        { title: "Programme Coordinator", type: "Full-time", applyUrl: "Programme Coordinator" },
        { title: "Medical Officer", type: "Full-time" },
        { title: "Accounts Executive (Closed)", type: "Full-time" },
        { title: "Design Intern", type: "Internship" },
        { title: "Research Assistant", openingType: "internship", type: "3 months" },
        { title: "Old Role", active: false },
        { title: "" },
      ],
    },
  },
  {
    baseComponent: "CareersUpload",
    props: {
      careersUploadPositions: [
        "General Application",
        "Programme Coordinator",
        "Medical Officer",
        "Accounts Executive",
        "Social Worker",
        "IT Support Specialist",
      ],
    },
  },
];

test("16. Careers form roles come from the Careers job cards on the page, not the saved positions", () => {
  const context = openings.getPageOpeningContext(careersPageLayout);
  assert.equal(context.hasCareersSection, true);
  assert.equal(context.defaultKind, "job");
  assert.deepEqual(context.jobs, ["Programme Coordinator", "Medical Officer"]);
  assert.deepEqual(context.internships, ["Design Intern", "Research Assistant"]);

  const { roles, source } = openings.resolveFormRoles(
    context,
    "job",
    careersPageLayout[2].props.careersUploadPositions,
  );
  assert.equal(source, "careers-section");
  assert.deepEqual(roles, ["Programme Coordinator", "Medical Officer"]);

  // The dropdown is those roles plus Other, nothing stale from the saved list.
  const { positionOptions } = computeActiveOpenings(roles);
  assert.deepEqual(
    positionOptions.map((o) => o.value),
    ["Programme Coordinator", "Medical Officer", "Other"],
  );

  // Server check uses the same list.
  assert.equal(openings.isRoleAllowed(roles, "medical officer"), true);
  assert.equal(openings.isRoleAllowed(roles, "Social Worker"), false);
  assert.equal(openings.isRoleAllowed(roles, "Accounts Executive"), false);
});

test("17. Without a Careers section the saved positions are the fallback", () => {
  const layout = careersPageLayout.filter((b) => b.baseComponent !== "Careers");
  const context = openings.getPageOpeningContext(layout);
  assert.equal(context.hasCareersSection, false);
  const { roles, source } = openings.resolveFormRoles(
    context,
    "job",
    "General Application\nSocial Worker\nIT Support Specialist (Closed)",
  );
  assert.equal(source, "saved");
  assert.deepEqual(roles, ["Social Worker"]);
});

test("18. A Careers section with no job cards leaves only Other", () => {
  const layout = [
    { baseComponent: "Careers", props: { careersItems: [{ title: "Design Intern", openingType: "internship" }] } },
    { baseComponent: "CareersUpload", props: { careersUploadPositions: ["Social Worker"] } },
  ];
  const { roles, source } = openings.resolveFormRoles(openings.getPageOpeningContext(layout), "job", ["Social Worker"]);
  assert.equal(source, "careers-section");
  assert.deepEqual(roles, []);
  assert.deepEqual(computeActiveOpenings(roles).positionOptions.map((o) => o.value), ["Other"]);
});

test("19. On the Internships page untyped cards are internships and feed the internship form", () => {
  const layout = [
    {
      baseComponent: "Careers",
      props: {
        careersItems: [
          { title: "Social Media and Digital Marketing", type: "Full-time" },
          { title: "Graphic Design and Video Editing", type: "Full-time" },
          { title: "Accounts Officer", openingType: "job" },
        ],
      },
    },
    { baseComponent: "InternshipUpload", props: { internshipUploadRoles: ["Stale Role"] } },
  ];
  const context = openings.getPageOpeningContext(layout);
  assert.equal(context.defaultKind, "internship");
  const { roles } = openings.resolveFormRoles(context, "internship", ["Stale Role"]);
  assert.deepEqual(roles, ["Social Media and Digital Marketing", "Graphic Design and Video Editing"]);
  assert.deepEqual(context.jobs, ["Accounts Officer"]);
  // Apply links pre-select by slug.
  assert.equal(openings.slugifyRole("Graphic Design and Video Editing"), "graphic-design-and-video-editing");
  assert.equal(
    resolveInitialSelection({
      activeOpenings: computeActiveOpenings(roles).activeOpenings,
      searchParam: "graphic-design-and-video-editing",
    }),
    "Graphic Design and Video Editing",
  );
});

test("20. Renderer, forms, Careers cards and API all use the shared openings list", () => {
  const renderer = readFile("components/cms/ComponentRenderer.js");
  assert.match(renderer, /getPageOpeningContext/);
  assert.match(renderer, /PAGE_OPENINGS_AWARE_COMPONENTS = new Set\(\["Careers", "CareersUpload", "InternshipUpload"\]\)/);

  const upload = readFile("components/site/CareersUpload/CareersUpload.js");
  assert.match(upload, /resolveFormRoles\(pageOpenings, "job"/);
  const internship = readFile("components/site/InternshipUpload/InternshipUpload.js");
  assert.match(internship, /resolveFormRoles\(pageOpenings, "internship"/);

  const route = readFile("app/api/public/careers-upload/route.js");
  assert.match(route, /getPageOpeningContext\(pageDoc\.layout\)/);
  assert.match(route, /resolveFormRoles\(context, "job"/);
  assert.match(route, /isRoleAllowed\(allowed\.roles, position\)/);

  const careers = readFile("components/site/Careers/Careers.js");
  assert.match(careers, /career-internship-badge/);
  assert.match(careers, /#internship-application-form/);
  assert.match(careers, /internship-select-role/);
  assert.match(careers, /\/api\/public\/internship-upload\/openings/);
});

test("21. Apply Now goes to Full name, never to the hidden spam trap, and a missing CV shows with the other errors", () => {
  const careers = readFile("components/site/Careers/Careers.js");
  assert.match(careers, /formEl\.querySelector\("#fullName, input\[name='fullName'\]"\)/);
  for (const file of ["components/site/CareersUpload/CareersUpload.js", "components/site/InternshipUpload/InternshipUpload.js"]) {
    const form = readFile(file);
    assert.match(form, /onFinishFailed=\{checkResume\}/, file);
    assert.match(form, /help=\{resumeError \|\| undefined\}/, file);
  }
});
