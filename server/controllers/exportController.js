const {
    AlignmentType,
    BorderStyle,
    Document,
    ExternalHyperlink,
    LevelFormat,
    Packer,
    Paragraph,
    Table,
    TableCell,
    TableLayoutType,
    TableRow,
    TextRun,
    WidthType
} = require("docx");
const { getOutputSectionsForTemplate, normalizeSectionLayout } = require("../utils/sectionLayout");
const { extractText, sanitizeRichText } = require("../utils/richText");
const { buildDownloadHeaders } = require("../utils/downloadHeaders");
const {
    ExportCapacityError,
    docxSlots,
    pdfQueue
} = require("../services/exportCapacity");
const { renderPdf } = require("../services/pdfRenderer");
const { config } = require("../config");

const normalizeArray = (value) => (Array.isArray(value) ? value : []);
const isRichTextEmpty = (value) => !value || value === "<p><br></p>" || value.trim() === "";
const hasText = (value = "") => String(value || "").trim().length > 0;

const escapeHtml = (value = "") =>
    String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/\"/g, "&quot;")
        .replace(/'/g, "&#39;");

const normalizeRichHtmlForExport = (value = "") =>
    sanitizeRichText(value)
        .replace(/(\s*<p><br><\/p>\s*){2,}/gi, "<p><br></p>")
        .replace(/(&nbsp;|\u00a0)+/gi, " ")
        .replace(/(<br\s*\/?>(\s|&nbsp;)*)+$/gi, "")
        .trim();

const formatDateShort = (dateString) => {
    if (!dateString) {
        return "";
    }

    const parsedDate = new Date(dateString);
    if (Number.isNaN(parsedDate.getTime())) {
        return String(dateString);
    }

    return parsedDate.toLocaleDateString("en-US", {
        month: "short",
        year: "numeric"
    });
};

const formatDateRange = (startDate, endDate) => {
    const start = formatDateShort(startDate);
    const end = formatDateShort(endDate);

    if (!start && !end) {
        return "N/A";
    }

    if (start && end) {
        return `${start} - ${end}`;
    }

    if (start && !end) {
        return `${start} - Present`;
    }

    return end || "N/A";
};

const formatPlainText = (value) => {
    if (!value) {
        return "";
    }

    return escapeHtml(value).replace(/\n/g, "<br />");
};

const stripHtml = (value = "") => extractText(value);
const getValidRichEntries = (entries) =>
    normalizeArray(entries)
        .map((entry) => normalizeRichHtmlForExport(entry))
        .filter((entry) => !isRichTextEmpty(entry));
const getValidEducationEntries = (education) =>
    normalizeArray(education).filter((edu = {}) =>
        [edu.degree, edu.school, edu.location, edu.startDate, edu.endDate, edu.additionalInfo]
            .some((field) => hasText(stripHtml(field || "")))
    );

const renderSkillsList = (skills, template = "A") => {
    const validSkills = normalizeArray(skills)
        .map((skill) => escapeHtml(skill))
        .filter(Boolean);

    if (validSkills.length === 0) {
        return "";
    }

    if (template === "C") {
        return `<div class="entry-block preview-text-block">${validSkills.join(", ")}</div>`;
    }

    return `<div class="entry-block"><ul class="preview-list">${validSkills
        .map((skill) => `<li>${skill}</li>`)
        .join("")}</ul></div>`;
};

const renderRichEntries = (entries) => {
    const validEntries = getValidRichEntries(entries);

    if (validEntries.length === 0) {
        return "";
    }

    return validEntries
        .map((entry) => `<div class="entry-block"><div class="preview-rich-entry">${entry}</div></div>`)
        .join("");
};

const renderEducationEntries = (education) => {
    const validEntries = getValidEducationEntries(education);
    if (validEntries.length === 0) {
        return "";
    }

    return validEntries
        .map((edu) => {
            const dateRange = formatDateRange(edu.startDate, edu.endDate);
            const normalizedAdditionalInfo = normalizeRichHtmlForExport(edu.additionalInfo || "");
            const hasLocation = hasText(edu.location);
            const hasDateRange = hasText(dateRange) && dateRange !== "N/A";

            return `
                <div class="entry-block preview-education-entry">
                    ${hasText(edu.school) ? `<div class="preview-education-school">${escapeHtml(edu.school)}</div>` : ""}
                    ${hasText(edu.degree) ? `<div>${escapeHtml(edu.degree)}</div>` : ""}
                    ${hasLocation ? `<div>${escapeHtml(edu.location)}</div>` : ""}
                    ${hasDateRange ? `<div class="preview-education-dates">${escapeHtml(dateRange)}</div>` : ""}
                    ${
                        normalizedAdditionalInfo && !isRichTextEmpty(normalizedAdditionalInfo)
                            ? `<div class="preview-rich-entry">${normalizedAdditionalInfo}</div>`
                            : ""
                    }
                </div>
            `;
        })
        .join("");
};

const renderSectionHtml = (sectionId, cvData = {}, template = "A") => {
    if (sectionId === "personal") {
        const rows = [
            { label: "Name", value: cvData.name },
            { label: "Email", value: cvData.email },
            { label: "Phone", value: cvData.phone },
            { label: "LinkedIn", value: cvData.linkedin }
        ].filter((row) => hasText(row.value));

        return `
            <section class="section-block">
                <h3>Personal Info</h3>
                <div class="entry-block preview-personal-block">
                    ${rows
                        .map(
                            (row) =>
                                `<div><span class="preview-label">${escapeHtml(row.label)}:</span> ${formatPlainText(row.value)}</div>`
                        )
                        .join("")}
                </div>
            </section>
        `;
    }

    if (sectionId === "skills") {
        const html = renderSkillsList(cvData.skills, template);
        if (!html) {
            return "";
        }
        return `
            <section class="section-block">
                <h3>Skills</h3>
                ${html}
            </section>
        `;
    }

    if (sectionId === "certifications") {
        const html = renderRichEntries(cvData.certifications);
        if (!html) {
            return "";
        }
        return `
            <section class="section-block">
                <h3>Certifications</h3>
                ${html}
            </section>
        `;
    }

    if (sectionId === "awards") {
        const html = renderRichEntries(cvData.awards);
        if (!html) {
            return "";
        }
        return `
            <section class="section-block">
                <h3>Awards</h3>
                ${html}
            </section>
        `;
    }

    if (sectionId === "summary") {
        if (!hasText(cvData.summary)) {
            return "";
        }
        return `
            <section class="section-block">
                <h3>Profile Summary</h3>
                <div class="entry-block preview-text-block">${formatPlainText(cvData.summary)}</div>
            </section>
        `;
    }

    if (sectionId === "work") {
        const html = renderRichEntries(cvData.workExperience);
        if (!html) {
            return "";
        }
        return `
            <section class="section-block">
                <h3>Work Experience</h3>
                ${html}
            </section>
        `;
    }

    if (sectionId === "volunteer") {
        const html = renderRichEntries(cvData.volunteerExperience);
        if (!html) {
            return "";
        }
        return `
            <section class="section-block">
                <h3>Volunteer Experience</h3>
                ${html}
            </section>
        `;
    }

    if (sectionId === "education") {
        const html = renderEducationEntries(cvData.education);
        if (!html) {
            return "";
        }
        return `
            <section class="section-block">
                <h3>Education</h3>
                ${html}
            </section>
        `;
    }

    if (sectionId === "projects") {
        const html = renderRichEntries(cvData.projects);
        if (!html) {
            return "";
        }
        return `
            <section class="section-block">
                <h3>Projects</h3>
                ${html}
            </section>
        `;
    }

    if (sectionId === "additional-info") {
        const html = renderRichEntries([cvData.additionalInfo || ""]);
        if (!html) {
            return "";
        }
        return `
            <section class="section-block">
                <h3>Additional Info</h3>
                ${html}
            </section>
        `;
    }

    return "";
};

const buildTemplateStyles = (template) => {
    const isTemplateB = template === "B";
    const isTemplateC = template === "C";

    const sharedStyles = `
        <style>
            * { box-sizing: border-box; }
            body {
                margin: 0;
                padding: 24px;
                background: #ffffff;
                color: #111827;
            }
            .preview-container {
                width: 100%;
                max-width: 100%;
                background: #ffffff;
                color: #111827;
                word-break: break-word;
                overflow-wrap: anywhere;
            }
            .preview-list,
            .preview-personal-block,
            .preview-text-block,
            .preview-empty,
            .preview-education-entry {
                margin-bottom: 16px;
            }
            .section-block,
            .entry-block {
                break-inside: avoid;
                page-break-inside: avoid;
            }
            h3 {
                break-after: avoid;
                page-break-after: avoid;
            }
            .preview-list {
                margin-top: 0;
                padding-left: 20px;
            }
            .preview-rich-entry { margin-bottom: 8px; }
            .preview-empty { color: #6b7280; }
            .preview-label { font-weight: 700; }
            .preview-education-school { font-weight: 700; }
            .preview-education-dates {
                color: #64748b;
                font-size: 0.8rem;
                margin: 4px 0;
            }
        </style>
    `;

    const templateAStyles = `
        <style>
            body { font-family: Arial, sans-serif; }
            .preview-container.template-A {
                display: flex;
                gap: 20px;
                border: 1px solid #d1d5db;
                padding: 20px;
            }
            .preview-container.template-A .left-column,
            .preview-container.template-A .right-column {
                min-width: 0;
            }
            .preview-container.template-A .left-column { width: 35%; }
            .preview-container.template-A .right-column { width: 65%; }
            .preview-container.template-A .left-column:empty { display: none; }
            .preview-container.template-A .left-column:empty + .right-column { width: 100%; }
            .preview-container.template-A h3 {
                margin: 0 0 8px;
                font-size: 1.1rem;
                font-weight: 700;
                border-bottom: 1px solid #d1d5db;
                padding-bottom: 4px;
                color: #111827;
            }
        </style>
    `;

    const templateBStyles = `
        <style>
            body { font-family: "Roboto", "Helvetica", sans-serif; }
            .preview-container.template-B {
                display: grid;
                grid-template-columns: 1fr 2.5fr;
                border: 1px solid #c7d2fe;
                min-height: 1000px;
            }
            .preview-container.template-B .left-column,
            .preview-container.template-B .right-column {
                min-width: 0;
            }
            .preview-container.template-B .left-column {
                background: linear-gradient(180deg, #1f3b63 0%, #11243f 100%);
                color: #f8fafc;
                padding: 26px 22px;
            }
            .preview-container.template-B .right-column {
                background: #ffffff;
                color: #111827;
                padding: 30px;
            }
            .preview-container.template-B h3 {
                margin: 0 0 8px;
                font-size: 1rem;
                font-weight: 700;
                text-transform: uppercase;
                letter-spacing: 0.04em;
                padding-bottom: 6px;
            }
            .preview-container.template-B .left-column h3 {
                color: #e2e8f0;
                border-bottom: 1px solid rgba(226, 232, 240, 0.5);
            }
            .preview-container.template-B .right-column h3 {
                color: #1f3b63;
                border-bottom: 2px solid #1f3b63;
            }
            .preview-container.template-B .preview-empty { color: #94a3b8; }
        </style>
    `;

    const templateCStyles = `
        <style>
            body { font-family: Arial, sans-serif; }
            .preview-container.template-C {
                display: block;
                border: 1px solid #d8e3ec;
                padding: 30px 34px;
                line-height: 1.36;
            }
            .preview-container.template-C .left-column { display: none; }
            .preview-container.template-C .right-column { width: 100%; }
            .preview-container.template-C h3 {
                margin: 18px 0 8px;
                padding-bottom: 4px;
                border-bottom: 2px solid #1a5276;
                color: #1a5276;
                font-size: 1.03rem;
                font-weight: 700;
            }
            .preview-container.template-C .preview-personal-block {
                text-align: center;
                margin-bottom: 16px;
                color: #444444;
                font-size: 0.85rem;
            }
            .preview-container.template-C .preview-personal-block > div:first-child {
                color: #1a5276;
                font-size: 1.45rem;
                font-weight: 700;
                margin-bottom: 4px;
            }
            .preview-container.template-C .preview-personal-block > div:first-child .preview-label {
                display: none;
            }
            .preview-container.template-C .preview-rich-entry,
            .preview-container.template-C .preview-text-block,
            .preview-container.template-C .preview-education-entry {
                margin-bottom: 8px;
                font-size: 0.9rem;
            }
            .preview-container.template-C .preview-education-dates {
                color: #111827;
                font-size: 0.9rem;
                font-style: normal;
            }
        </style>
    `;

    return `${sharedStyles}${isTemplateC ? templateCStyles : isTemplateB ? templateBStyles : templateAStyles}`;
};

const generateHTML = (cvData, template) => {
    const safeTemplate = template === "C" ? "C" : template === "B" ? "B" : "A";
    const sectionLayout = normalizeSectionLayout(cvData?.sectionLayout, cvData || {});
    const ordered = getOutputSectionsForTemplate(sectionLayout, safeTemplate, cvData || {});

    const leftHtml = ordered.left.map((sectionId) => renderSectionHtml(sectionId, cvData || {}, safeTemplate)).join("");
    const rightHtml = ordered.right.map((sectionId) => renderSectionHtml(sectionId, cvData || {}, safeTemplate)).join("");

    return `
        <html>
            <head>
                <meta charset="UTF-8" />
                ${buildTemplateStyles(safeTemplate)}
            </head>
            <body>
                <div class="preview-container template-${safeTemplate}">
                    <div class="left-column">${leftHtml}</div>
                    <div class="right-column">${rightHtml}</div>
                </div>
            </body>
        </html>
    `;
};

const parseInlineHtmlToWordRuns = (html, options = {}) => {
    const source = String(html || "");
    const tokens = source.match(/<[^>]+>|[^<]+/g) || [];
    const styleState = { bold: 0, italics: 0, underline: 0 };
    const linkStack = [];
    const runs = [];

    tokens.forEach((token) => {
        if (token.startsWith("<")) {
            const lower = token.toLowerCase();

            if (/<br\s*\/?\s*>/.test(lower)) {
                runs.push(new TextRun({ break: 1 }));
                return;
            }

            if (/<(strong|b)(\s|>)/.test(lower)) {
                styleState.bold += 1;
                return;
            }

            if (/<\/(strong|b)>/.test(lower)) {
                styleState.bold = Math.max(0, styleState.bold - 1);
                return;
            }

            if (/<(em|i)(\s|>)/.test(lower)) {
                styleState.italics += 1;
                return;
            }

            if (/<\/(em|i)>/.test(lower)) {
                styleState.italics = Math.max(0, styleState.italics - 1);
                return;
            }

            if (/<u(\s|>)/.test(lower)) {
                styleState.underline += 1;
                return;
            }

            if (/<\/u>/.test(lower)) {
                styleState.underline = Math.max(0, styleState.underline - 1);
                return;
            }

            if (/<a(\s|>)/.test(lower)) {
                const hrefMatch = token.match(/href\s*=\s*['\"]([^'\"]+)['\"]/i);
                linkStack.push(hrefMatch ? hrefMatch[1] : "");
                return;
            }

            if (/<\/a>/.test(lower)) {
                linkStack.pop();
            }

            return;
        }

        // extractText trims the token; keep spaces that separate adjacent runs.
        const content = extractText(token);
        const text = content
            ? `${/^\s/.test(token) ? " " : ""}${content}${/\s$/.test(token) ? " " : ""}`
            : (/^\s+$/.test(token) ? " " : "");
        if (!text) {
            return;
        }

        const textRunOptions = {
            text,
            bold: styleState.bold > 0,
            italics: styleState.italics > 0,
            underline: styleState.underline > 0 ? {} : undefined,
            color: options.color,
            size: options.size,
            font: options.font
        };

        const currentLink = linkStack[linkStack.length - 1];
        if (currentLink) {
            runs.push(
                new ExternalHyperlink({
                    link: currentLink,
                    children: [
                        new TextRun({
                            ...textRunOptions,
                            color: "0563C1",
                            underline: {}
                        })
                    ]
                })
            );
            return;
        }

        runs.push(new TextRun(textRunOptions));
    });

    if (runs.length === 0) {
        return [new TextRun({ text: "N/A", color: options.color, size: options.size })];
    }

    return runs;
};

const extractInnerTagContent = (html, tagName) => {
    const re = new RegExp(`^<${tagName}[^>]*>([\\s\\S]*)<\\/${tagName}>$`, "i");
    const match = String(html || "").match(re);
    return match ? match[1] : html;
};

const htmlToWordBlocks = (html, options = {}) => {
    const source = normalizeRichHtmlForExport(html);
    if (!source || isRichTextEmpty(source)) {
        return [];
    }

    const blocks = [];
    const blockRegex = /<(ul|ol|p|div)[^>]*>[\s\S]*?<\/\1>|<br\s*\/?>/gi;

    let match;
    while ((match = blockRegex.exec(source))) {
        const token = match[0];
        const lower = token.toLowerCase();

        if (lower.startsWith("<ul")) {
            const ulInner = extractInnerTagContent(token, "ul");
            const liMatches = ulInner.match(/<li[^>]*>[\s\S]*?<\/li>/gi) || [];
            liMatches.forEach((li) => {
                const liInner = extractInnerTagContent(li, "li");
                blocks.push({
                    kind: "bullet",
                    runs: parseInlineHtmlToWordRuns(liInner, options)
                });
            });
            continue;
        }

        if (lower.startsWith("<ol")) {
            const olInner = extractInnerTagContent(token, "ol");
            const liMatches = olInner.match(/<li[^>]*>[\s\S]*?<\/li>/gi) || [];
            liMatches.forEach((li) => {
                const liInner = extractInnerTagContent(li, "li");
                blocks.push({
                    kind: "numbered",
                    runs: parseInlineHtmlToWordRuns(liInner, options)
                });
            });
            continue;
        }

        if (lower.startsWith("<p") || lower.startsWith("<div")) {
            const tagName = lower.startsWith("<p") ? "p" : "div";
            const inner = extractInnerTagContent(token, tagName);
            if (!isRichTextEmpty(inner)) {
                blocks.push({
                    kind: "paragraph",
                    runs: parseInlineHtmlToWordRuns(inner, options)
                });
            }
        }
    }

    if (blocks.length === 0) {
        blocks.push({ kind: "paragraph", runs: parseInlineHtmlToWordRuns(source, options) });
    }

    return blocks;
};

const quillHtmlToWordParagraphs = (html, options = {}) => {
    const blocks = htmlToWordBlocks(html, options);
    const paragraphs = [];

    blocks.forEach((block) => {
        const children = (block.runs || []).map((run) => {
            if (run instanceof TextRun || run instanceof ExternalHyperlink) {
                return run;
            }
            return new TextRun(String(run || ""));
        });

        const paragraphOptions = {
            children: children.length > 0 ? children : [new TextRun("N/A")],
            spacing: { after: options.after || 140 },
            keepLines: true
        };

        if (block.kind === "bullet") {
            paragraphOptions.bullet = { level: 0 };
        }

        if (block.kind === "numbered") {
            paragraphOptions.numbering = {
                reference: "cv-numbered",
                level: 0
            };
        }

        paragraphs.push(new Paragraph(paragraphOptions));
    });

    return paragraphs;
};

const createWordHeading = (text, styleOptions = {}) =>
    new Paragraph({
        children: [
            new TextRun({
                text,
                bold: true,
                color: styleOptions.headingColor || "111827",
                size: styleOptions.headingSize || 28
            })
        ],
        keepNext: true,
        keepLines: true,
        spacing: {
            before: styleOptions.before || 240,
            after: styleOptions.after || 120
        },
        border: {
            bottom: {
                color: styleOptions.borderColor || "D1D5DB",
                space: 1,
                style: BorderStyle.SINGLE,
                size: 6
            }
        }
    });

const createWordKeyValue = (label, value, options = {}) =>
    new Paragraph({
        children: [
            new TextRun({ text: `${label}: `, bold: true, color: options.labelColor || options.color || "111827" }),
            new TextRun({ text: value || "N/A", color: options.color || "111827" })
        ],
        spacing: { after: 70 },
        keepLines: true
    });

const createWordSpacer = () => new Paragraph({ text: "", spacing: { after: 80 } });

const createProfessionalSectionHeader = (text) =>
    new Paragraph({
        spacing: { before: 180, after: 70 },
        keepNext: true,
        keepLines: true,
        border: {
            bottom: { style: BorderStyle.SINGLE, size: 6, color: "1A5276", space: 1 }
        },
        children: [
            new TextRun({
                text,
                bold: true,
                size: 24,
                color: "1A5276",
                font: "Arial"
            })
        ]
    });

const createProfessionalBodyParagraph = (text) =>
    new Paragraph({
        spacing: { before: 30, after: 70 },
        keepLines: true,
        children: [
            new TextRun({
                text: text || "N/A",
                size: 20,
                font: "Arial",
                color: "111111"
            })
        ]
    });

const createProfessionalSkillLine = (label, content) =>
    new Paragraph({
        spacing: { before: 30, after: 50 },
        keepLines: true,
        children: [
            new TextRun({ text: `${label}: `, bold: true, size: 20, font: "Arial", color: "111111" }),
            new TextRun({ text: content || "N/A", size: 20, font: "Arial", color: "111111" })
        ]
    });

const createProfessionalFallbackParagraph = (text = "N/A") =>
    new Paragraph({
        spacing: { after: 80 },
        keepLines: true,
        children: [new TextRun({ text, size: 20, font: "Arial", color: "111111" })]
    });

const createWordFallbackParagraph = (text = "N/A") =>
    new Paragraph({
        children: [new TextRun({ text })],
        spacing: { after: 120 },
        keepLines: true
    });

const addWordSectionFromHtmlArray = (target, heading, entries, styleOptions = {}) => {
    target.push(createWordHeading(heading, styleOptions));

    const validEntries = normalizeArray(entries)
        .map((entry) => normalizeRichHtmlForExport(entry))
        .filter((entry) => !isRichTextEmpty(entry));
    if (validEntries.length === 0) {
        target.push(createWordFallbackParagraph("N/A"));
        return;
    }

    validEntries.forEach((entry, index) => {
        quillHtmlToWordParagraphs(entry).forEach((paragraph) => target.push(paragraph));
        if (index < validEntries.length - 1) {
            target.push(createWordSpacer());
        }
    });
};

const addWordSectionFromString = (target, heading, text, styleOptions = {}) => {
    target.push(createWordHeading(heading, styleOptions));

    if (!text || !String(text).trim()) {
        target.push(createWordFallbackParagraph("N/A"));
        return;
    }

    const lines = String(text).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (lines.length === 0) {
        target.push(createWordFallbackParagraph("N/A"));
        return;
    }

    lines.forEach((line) => {
        target.push(
            new Paragraph({
                children: [new TextRun(line)],
                spacing: { after: 120 },
                keepLines: true
            })
        );
    });
};

const addWordSkills = (target, skills, styleOptions = {}) => {
    target.push(createWordHeading("Skills", styleOptions));

    const entries = normalizeArray(skills).map((skill) => String(skill || "").trim()).filter(Boolean);
    if (entries.length === 0) {
        target.push(createWordFallbackParagraph("N/A"));
        return;
    }

    entries.forEach((skill) => {
        target.push(
            new Paragraph({
                text: skill,
                bullet: { level: 0 },
                spacing: { after: 100 },
                keepLines: true
            })
        );
    });
};

const addWordEducation = (target, education, styleOptions = {}) => {
    target.push(createWordHeading("Education", styleOptions));

    const entries = normalizeArray(education);
    if (entries.length === 0) {
        target.push(createWordFallbackParagraph("N/A"));
        return;
    }

    entries.forEach((edu, index) => {
        const dateText = formatDateRange(edu.startDate, edu.endDate);
        const normalizedAdditionalInfo = normalizeRichHtmlForExport(edu.additionalInfo || "");
        const hasDate = hasText(dateText) && dateText !== "N/A";

        if (hasText(edu.school)) {
            target.push(
                new Paragraph({
                    children: [new TextRun({ text: edu.school, bold: true, size: 27 })],
                    spacing: { after: 60 },
                    keepLines: true
                })
            );
        }

        if (hasText(edu.degree)) {
            target.push(createWordFallbackParagraph(edu.degree));
        }

        if (hasText(edu.location)) {
            target.push(createWordFallbackParagraph(edu.location));
        }

        if (hasDate) {
            target.push(
                new Paragraph({
                    children: [new TextRun({ text: dateText, color: "64748B" })],
                    spacing: { after: 80 },
                    keepLines: true
                })
            );
        }

        if (normalizedAdditionalInfo && !isRichTextEmpty(normalizedAdditionalInfo)) {
            quillHtmlToWordParagraphs(normalizedAdditionalInfo).forEach((paragraph) =>
                target.push(paragraph)
            );
        }

        if (index < entries.length - 1) {
            target.push(createWordSpacer());
        }
    });
};

const addWordSectionById = (target, sectionId, cvData, styleOptions = {}, personalOptions = {}) => {
    if (sectionId === "personal") {
        const rows = [
            { label: "Name", value: cvData.name || "" },
            { label: "Email", value: cvData.email || "" },
            { label: "Phone", value: cvData.phone || "" },
            { label: "LinkedIn", value: cvData.linkedin || "" }
        ].filter((row) => hasText(row.value));

        target.push(createWordHeading("Personal Info", styleOptions));
        rows.forEach((row) => target.push(createWordKeyValue(row.label, row.value, personalOptions)));
        return;
    }

    if (sectionId === "skills") {
        const entries = normalizeArray(cvData.skills).map((skill) => String(skill || "").trim()).filter(Boolean);
        if (entries.length === 0) {
            return;
        }
        addWordSkills(target, cvData.skills, styleOptions);
        return;
    }

    if (sectionId === "certifications") {
        if (getValidRichEntries(cvData.certifications).length === 0) {
            return;
        }
        addWordSectionFromHtmlArray(target, "Certifications", cvData.certifications, styleOptions);
        return;
    }

    if (sectionId === "awards") {
        if (getValidRichEntries(cvData.awards).length === 0) {
            return;
        }
        addWordSectionFromHtmlArray(target, "Awards", cvData.awards, styleOptions);
        return;
    }

    if (sectionId === "summary") {
        if (!hasText(cvData.summary)) {
            return;
        }
        addWordSectionFromString(target, "Profile Summary", cvData.summary, styleOptions);
        return;
    }

    if (sectionId === "work") {
        if (getValidRichEntries(cvData.workExperience).length === 0) {
            return;
        }
        addWordSectionFromHtmlArray(target, "Work Experience", cvData.workExperience, styleOptions);
        return;
    }

    if (sectionId === "volunteer") {
        if (getValidRichEntries(cvData.volunteerExperience).length === 0) {
            return;
        }
        addWordSectionFromHtmlArray(target, "Volunteer Experience", cvData.volunteerExperience, styleOptions);
        return;
    }

    if (sectionId === "education") {
        if (getValidEducationEntries(cvData.education).length === 0) {
            return;
        }
        addWordEducation(target, cvData.education, styleOptions);
        return;
    }

    if (sectionId === "projects") {
        if (getValidRichEntries(cvData.projects).length === 0) {
            return;
        }
        addWordSectionFromHtmlArray(target, "Projects", cvData.projects, styleOptions);
        return;
    }

    if (sectionId === "additional-info") {
        if (getValidRichEntries([cvData.additionalInfo || ""]).length === 0) {
            return;
        }
        addWordSectionFromHtmlArray(target, "Additional Info", [cvData.additionalInfo], styleOptions);
    }
};

const buildWordTemplateA = (cvData) => {
    const left = [];
    const right = [];
    const style = { borderColor: "D1D5DB", headingColor: "111827" };
    const sectionLayout = normalizeSectionLayout(cvData?.sectionLayout, cvData || {});
    const ordered = getOutputSectionsForTemplate(sectionLayout, "A", cvData || {});
    ordered.right.forEach((sectionId) => addWordSectionById(right, sectionId, cvData, style));

    return {
        left,
        right,
        leftWidth: 3290,
        rightWidth: 6110,
        leftCellFill: null,
        leftTextColor: "111827"
    };
};

const buildWordTemplateB = (cvData) => {
    const left = [];
    const right = [];

    const leftHeadingStyle = { borderColor: "E2E8F0", headingColor: "E2E8F0" };
    const rightHeadingStyle = { borderColor: "1F3B63", headingColor: "1F3B63" };
    const sectionLayout = normalizeSectionLayout(cvData?.sectionLayout, cvData || {});
    const ordered = getOutputSectionsForTemplate(sectionLayout, "B", cvData || {});

    ordered.left.forEach((sectionId) =>
        addWordSectionById(left, sectionId, cvData, leftHeadingStyle, { color: "F8FAFC", labelColor: "E2E8F0" })
    );
    ordered.right.forEach((sectionId) => addWordSectionById(right, sectionId, cvData, rightHeadingStyle));

    return {
        left,
        right,
        leftWidth: 2800,
        rightWidth: 6600,
        leftCellFill: "1F3B63",
        leftTextColor: "F8FAFC"
    };
};

const getProfessionalContactParts = (cvData = {}) =>
    [cvData.email, cvData.phone]
        .map((value) => String(value || "").trim())
        .filter(Boolean);

const addProfessionalRichEntries = (target, heading, entries) => {
    const validEntries = normalizeArray(entries)
        .map((entry) => normalizeRichHtmlForExport(entry))
        .filter((entry) => !isRichTextEmpty(entry));

    if (validEntries.length === 0) {
        return;
    }

    target.push(createProfessionalSectionHeader(heading));
    validEntries.forEach((entry, index) => {
        quillHtmlToWordParagraphs(entry, { size: 20, font: "Arial", after: 70 }).forEach((paragraph) =>
            target.push(paragraph)
        );
        if (index < validEntries.length - 1) {
            target.push(createWordSpacer());
        }
    });
};

const addProfessionalSkills = (target, skills) => {
    const entries = normalizeArray(skills).map((skill) => String(skill || "").trim()).filter(Boolean);
    if (entries.length === 0) {
        return;
    }

    target.push(createProfessionalSectionHeader("Key Skills"));
    let plainSkills = [];
    const flushPlainSkills = () => {
        if (plainSkills.length === 0) {
            return;
        }

        target.push(createProfessionalBodyParagraph(plainSkills.join(", ")));
        plainSkills = [];
    };

    entries.forEach((skill) => {
        const labelMatch = skill.match(/^([^:]{2,40}):\s*(.+)$/);
        if (labelMatch) {
            flushPlainSkills();
            target.push(createProfessionalSkillLine(labelMatch[1], labelMatch[2]));
            return;
        }

        plainSkills.push(skill);
    });
    flushPlainSkills();
};

const addProfessionalEducation = (target, education) => {
    const entries = getValidEducationEntries(education);
    if (entries.length === 0) {
        return;
    }

    target.push(createProfessionalSectionHeader("Education"));
    entries.forEach((edu, index) => {
        const titleParts = [edu.degree, edu.school].map((value) => String(value || "").trim()).filter(Boolean);
        const dateText = formatDateRange(edu.startDate, edu.endDate);

        target.push(
            new Paragraph({
                spacing: { before: index === 0 ? 20 : 100, after: 20 },
                keepLines: true,
                children: [
                    new TextRun({
                        text: titleParts.join(" - ") || "Education",
                        bold: true,
                        size: 21,
                        font: "Arial",
                        color: "111111"
                    })
                ]
            })
        );

        const metaParts = [edu.location, dateText !== "N/A" ? dateText : ""]
            .map((value) => String(value || "").trim())
            .filter(Boolean);
        if (metaParts.length > 0) {
            target.push(
                new Paragraph({
                    spacing: { after: 45 },
                    keepLines: true,
                    children: [
                        new TextRun({
                            text: metaParts.join(" | "),
                            size: 20,
                            font: "Arial",
                            color: "111111"
                        })
                    ]
                })
            );
        }

        const normalizedAdditionalInfo = normalizeRichHtmlForExport(edu.additionalInfo || "");
        if (normalizedAdditionalInfo && !isRichTextEmpty(normalizedAdditionalInfo)) {
            quillHtmlToWordParagraphs(normalizedAdditionalInfo, { size: 20, font: "Arial", after: 65 }).forEach((paragraph) =>
                target.push(paragraph)
            );
        }
    });
};

const buildWordTemplateCChildren = (cvData = {}) => {
    const children = [];
    const name = String(cvData.name || "").trim() || "Untitled CV";
    const contactParts = getProfessionalContactParts(cvData);
    const linkedin = String(cvData.linkedin || "").trim();
    const ordered = getOutputSectionsForTemplate(cvData?.sectionLayout, "C", cvData || {});
    const sectionOrder = ordered.linear.filter((sectionId) => sectionId !== "personal");

    children.push(
        new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 55 },
            children: [
                new TextRun({
                    text: name,
                    bold: true,
                    size: 40,
                    font: "Arial",
                    color: "1A5276"
                })
            ]
        })
    );

    if (contactParts.length > 0) {
        children.push(
            new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 45 },
                children: [
                    new TextRun({
                        text: contactParts.join(" | "),
                        size: 18,
                        font: "Arial",
                        color: "444444"
                    })
                ]
            })
        );
    }

    if (linkedin) {
        children.push(
            new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 120 },
                children: [
                    new TextRun({
                        text: linkedin,
                        size: 18,
                        font: "Arial",
                        color: "2E86C1"
                    })
                ]
            })
        );
    }

    sectionOrder.forEach((sectionId) => {
        if (sectionId === "summary" && hasText(cvData.summary)) {
            children.push(createProfessionalSectionHeader("Professional Summary"));
            String(cvData.summary || "")
                .split(/\r?\n/)
                .map((line) => line.trim())
                .filter(Boolean)
                .forEach((line) => children.push(createProfessionalBodyParagraph(line)));
            return;
        }

        if (sectionId === "skills") {
            addProfessionalSkills(children, cvData.skills);
            return;
        }

        if (sectionId === "projects") {
            addProfessionalRichEntries(children, "Projects", cvData.projects);
            return;
        }

        if (sectionId === "work") {
            addProfessionalRichEntries(children, "Experience", cvData.workExperience);
            return;
        }

        if (sectionId === "volunteer") {
            addProfessionalRichEntries(children, "Volunteer Experience", cvData.volunteerExperience);
            return;
        }

        if (sectionId === "education") {
            addProfessionalEducation(children, cvData.education);
            return;
        }

        if (sectionId === "certifications") {
            addProfessionalRichEntries(children, "Certifications", cvData.certifications);
            return;
        }

        if (sectionId === "awards") {
            addProfessionalRichEntries(children, "Awards", cvData.awards);
            return;
        }

        if (sectionId === "additional-info") {
            addProfessionalRichEntries(children, "Additional Information", [cvData.additionalInfo]);
        }
    });

    if (children.length === 1) {
        children.push(createProfessionalFallbackParagraph("Add CV content to generate a professional document."));
    }

    return children;
};

const buildWordDocument = (cvData = {}, template = "A") => {
    const safeTemplate = template === "C" ? "C" : template === "B" ? "B" : "A";

    if (safeTemplate === "C") {
        return new Document({
            numbering: {
                config: [
                    {
                        reference: "cv-numbered",
                        levels: [
                            {
                                level: 0,
                                format: LevelFormat.DECIMAL,
                                text: "%1.",
                                alignment: AlignmentType.START
                            }
                        ]
                    }
                ]
            },
            sections: [
                {
                    properties: {
                        page: {
                            size: { width: 11906, height: 16838 },
                            margin: { top: 720, right: 900, bottom: 720, left: 900 }
                        }
                    },
                    children: buildWordTemplateCChildren(cvData)
                }
            ]
        });
    }

    const templateModel = safeTemplate === "B" ? buildWordTemplateB(cvData) : buildWordTemplateA(cvData);

    const leftCell = new TableCell({
        width: { size: templateModel.leftWidth, type: WidthType.DXA },
        children: templateModel.left,
        shading: templateModel.leftCellFill
            ? {
                  fill: templateModel.leftCellFill
              }
            : undefined,
        borders: {
            top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
            right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
            bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
            left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" }
        },
        margins: {
            top: 140,
            right: 160,
            bottom: 140,
            left: 160
        }
    });

    const rightCell = new TableCell({
        width: { size: templateModel.rightWidth, type: WidthType.DXA },
        children: templateModel.right,
        borders: {
            top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
            right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
            bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
            left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" }
        },
        margins: {
            top: 140,
            right: 160,
            bottom: 140,
            left: 160
        }
    });

    const layoutTable = new Table({
        width: {
            size: templateModel.leftWidth + templateModel.rightWidth,
            type: WidthType.DXA
        },
        layout: TableLayoutType.FIXED,
        rows: [
            new TableRow({
                cantSplit: false,
                children: [leftCell, rightCell]
            })
        ],
        borders: {
            top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
            right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
            bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
            left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
            insideHorizontal: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
            insideVertical: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" }
        }
    });

    return new Document({
        numbering: {
            config: [
                {
                    reference: "cv-numbered",
                    levels: [
                        {
                            level: 0,
                            format: LevelFormat.DECIMAL,
                            text: "%1.",
                            alignment: AlignmentType.START
                        }
                    ]
                }
            ]
        },
        sections: [
            {
                children: [layoutTable]
            }
        ]
    });
};

const exportPDF = async (req, res) => {
    let cancelled = false;
    req.on("aborted", () => {
        cancelled = true;
    });
    res.on("close", () => {
        if (!res.writableEnded) {
            cancelled = true;
        }
    });

    try {
        const { cvData, template, filename } = req.exportRequest;
        const htmlContent = generateHTML(cvData, template);
        const pdfBuffer = await pdfQueue.run(() => renderPdf(htmlContent, {
            isCancelled: () => cancelled
        }));

        if (cancelled) {
            return;
        }

        res.set(buildDownloadHeaders(filename, "pdf", "application/pdf"));
        return res.send(pdfBuffer);
    } catch (err) {
        if (cancelled || res.headersSent) {
            return;
        }
        if (err instanceof ExportCapacityError) {
            if (err.retryAfter) {
                res.set("Retry-After", String(err.retryAfter));
            }
            return res.status(err.statusCode).json({ error: err.code, message: err.message });
        }
        if (err.code === "pdf_page_limit_exceeded") {
            return res.status(422).json({ error: err.code, message: err.message });
        }
        if (err.code === "pdf_export_timeout") {
            return res.status(503).json({ error: err.code, message: err.message });
        }
        console.error("PDF export failed:", err.message);
        return res.status(500).json({ error: "pdf_export_failed", message: "Failed to generate PDF." });
    }
};

const exportWord = async (req, res) => {
    let cancelled = false;
    req.on("aborted", () => {
        cancelled = true;
    });
    res.on("close", () => {
        if (!res.writableEnded) {
            cancelled = true;
        }
    });

    try {
        const { cvData, template, filename } = req.exportRequest;
        const buffer = await docxSlots.run(async () => {
            const operation = Packer.toBuffer(buildWordDocument(cvData, template));
            let timer;
            const timeout = new Promise((resolve, reject) => {
                timer = setTimeout(() => {
                    const error = new Error("DOCX export exceeded its execution timeout.");
                    error.code = "docx_export_timeout";
                    reject(error);
                }, config.docxExecutionMs);
            });
            try {
                return await Promise.race([operation, timeout]);
            } finally {
                clearTimeout(timer);
            }
        });

        if (cancelled) {
            return;
        }

        res.set(buildDownloadHeaders(
            filename,
            "docx",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        ));
        return res.send(buffer);
    } catch (err) {
        if (cancelled || res.headersSent) {
            return;
        }
        if (err instanceof ExportCapacityError) {
            return res.status(err.statusCode).json({ error: err.code, message: err.message });
        }
        if (err.code === "docx_export_timeout") {
            return res.status(503).json({ error: err.code, message: err.message });
        }
        console.error("DOCX export failed:", err.message);
        return res.status(500).json({ error: "docx_export_failed", message: "Failed to generate DOCX." });
    }
};

module.exports = {
    exportPDF,
    exportWord,
    generateHTML,
    buildTemplateStyles,
    renderRichEntries,
    renderEducationEntries,
    normalizeRichHtmlForExport,
    formatDateShort,
    formatDateRange,
    quillHtmlToWordParagraphs,
    htmlToWordBlocks,
    parseInlineHtmlToWordRuns,
    buildWordDocument,
    buildWordTemplateA,
    buildWordTemplateB,
    buildWordTemplateCChildren
};
