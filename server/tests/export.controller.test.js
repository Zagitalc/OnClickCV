const {
    generateHTML,
    buildTemplateStyles,
    renderRichEntries,
    renderEducationEntries,
    normalizeRichHtmlForExport,
    formatDateShort,
    formatDateRange,
    htmlToWordBlocks,
    quillHtmlToWordParagraphs,
    buildWordDocument,
    buildWordTemplateA,
    buildWordTemplateB,
    buildWordTemplateCChildren
} = require("../controllers/exportController");

describe("exportController helpers", () => {
    it("renders rich entries without comma-joining artifacts", () => {
        const html = renderRichEntries(["<p>First</p>", "<p>Second</p>"]);

        expect(html).toContain("<p>First</p>");
        expect(html).toContain("<p>Second</p>");
        expect(html).not.toContain("</div>,<div");
    });

    it("renders education blocks with additional info", () => {
        const html = renderEducationEntries([
            {
                degree: "BSc",
                school: "Durham University",
                location: "Durham",
                startDate: "2018-09-01",
                endDate: "2022-06-01",
                additionalInfo: "<p>Honors</p>"
            }
        ]);

        expect(html).toContain("Durham University");
        expect(html).toContain("BSc");
        expect(html).toContain("<p>Honors</p>");
        expect(html).toContain("Sep 2018 - Jun 2022");
    });

    it("builds template B styles with grid layout", () => {
        const css = buildTemplateStyles("B");

        expect(css).toContain("grid-template-columns: 1fr 2.5fr");
        expect(css).toContain("linear-gradient(180deg, #1f3b63 0%, #11243f 100%)");
    });

    it("builds template C styles with the professional single-column layout", () => {
        const css = buildTemplateStyles("C");

        expect(css).toContain("preview-container.template-C");
        expect(css).toContain("border-bottom: 2px solid #1a5276");
        expect(css).toContain("left-column { display: none; }");
        expect(css).toContain("font-style: normal");
    });

    it("generates template C HTML with compact skills and normalized education dates", () => {
        const html = generateHTML(
            {
                name: "Jane Doe",
                email: "jane@example.com",
                summary: "Full-stack developer",
                skills: ["React", "Node.js", "Express", "PostgreSQL"],
                education: [
                    {
                        degree: "MSc Human-Computer Interaction",
                        school: "University of York",
                        location: "York, UK",
                        startDate: "2016-01-01",
                        endDate: "2017-01-01"
                    }
                ],
                sectionLayout: {
                    left: ["personal", "skills"],
                    right: ["summary", "education"],
                    editorCardOrder: []
                }
            },
            "C"
        );

        expect(html).toContain("React, Node.js, Express, PostgreSQL");
        expect(html).not.toContain('<ul class="preview-list"><li>React</li>');
        expect(html).toContain("Jan 2016 - Jan 2017");
    });

    it("generates template B HTML with personal, volunteer, and list sections", () => {
        const cvData = {
            name: "Jane Doe",
            email: "jane@example.com",
            phone: "(123) 456-7890",
            linkedin: "https://linkedin.com/in/jane",
            summary: "Senior engineer",
            workExperience: ["<p>Built systems</p>"],
            volunteerExperience: ["<p>Mentored students</p>"],
            education: [],
            skills: ["Node.js", "React"],
            projects: ["<p>Portfolio app</p>"],
            certifications: ["<p>AWS SA</p>"],
            awards: ["<p>Dean's List</p>"]
        };

        const html = generateHTML(cvData, "B");

        expect(html).toContain("template-B");
        expect(html).toContain("LinkedIn:");
        expect(html).toContain("https://linkedin.com/in/jane");
        expect(html).toContain("Volunteer Experience");
        expect(html).toContain("<p>Mentored students</p>");
        expect(html).toContain("<p>AWS SA</p>");
        expect(html).toContain("<p>Dean's List</p>");
        expect(html).not.toContain("</div>,<div");
        expect(html).toContain("section-block");
        expect(html).toContain("entry-block");
        expect(html).toContain('<ul class="preview-list">');
    });

    it("normalizes rich html while preserving useful markup", () => {
        const normalized = normalizeRichHtmlForExport(
            "<p>Line 1</p><p><br></p><p><br></p><ul><li><strong>Item</strong></li></ul><p>&nbsp;&nbsp;</p>"
        );

        expect(normalized).toContain("<p>Line 1</p>");
        expect(normalized).toContain("<ul><li><strong>Item</strong></li></ul>");
        expect(normalized).not.toContain("<p><br></p><p><br></p>");
    });

    it("formats dates with short month and year", () => {
        expect(formatDateShort("2001-09-01")).toBe("Sep 2001");
        expect(formatDateRange("2001-09-01", "2003-07-01")).toBe("Sep 2001 - Jul 2003");
        expect(formatDateRange("2001-09-01", "")).toBe("Sep 2001 - Present");
        expect(formatDateRange("", "")).toBe("N/A");
    });

    it("parses quill html blocks with paragraph, bullet, and numbered items", () => {
        const blocks = htmlToWordBlocks(
            "<p><strong>Hello</strong> world</p><ul><li>One</li><li>Two</li></ul><ol><li>First</li></ol>"
        );

        expect(blocks).toHaveLength(4);
        expect(blocks[0].kind).toBe("paragraph");
        expect(blocks[1].kind).toBe("bullet");
        expect(blocks[2].kind).toBe("bullet");
        expect(blocks[3].kind).toBe("numbered");
    });

    it("preserves spaces around hyperlinks and between styled runs", () => {
        const { runs } = htmlToWordBlocks(
            '<p>Published the <a href="https://example.org/atlas">survey atlas</a> with <b>rail</b> <em>data</em>.</p>'
        )[0];
        const textRuns = [];
        const collectText = (component) => {
            if (component.rootKey === "w:externalHyperlink") {
                component.options.children.forEach(collectText);
                return;
            }
            if (component.rootKey === "w:t") {
                textRuns.push(...component.root.filter((child) => typeof child === "string"));
                return;
            }
            (Array.isArray(component.root) ? component.root : []).filter((child) => child && typeof child === "object").forEach(collectText);
        };
        runs.forEach(collectText);
        expect(textRuns.join("")).toBe("Published the survey atlas with rail data.");
    });

    it("converts quill html into multiple word paragraphs", () => {
        const paragraphs = quillHtmlToWordParagraphs(
            "<p>Line 1</p><p><em>Line 2</em></p><ul><li>Item A</li><li>Item B</li></ul>"
        );

        expect(paragraphs.length).toBeGreaterThanOrEqual(4);
    });

    it("builds template A/B word models with expected column widths", () => {
        const cvData = {
            name: "Test",
            skills: ["React"],
            workExperience: ["<p>Did things</p>"],
            volunteerExperience: [],
            education: [],
            projects: []
        };

        const modelA = buildWordTemplateA(cvData);
        const modelB = buildWordTemplateB(cvData);

        expect(modelA.leftWidth).toBe(3290);
        expect(modelA.rightWidth).toBe(6110);
        expect(modelB.leftWidth).toBe(2800);
        expect(modelB.rightWidth).toBe(6600);
    });

    it("buildWordDocument creates a single table-based section for two-column layout", () => {
        const doc = buildWordDocument({ name: "Demo", skills: ["JS"] }, "B");

        expect(doc).toBeDefined();
        expect(doc.documentWrapper).toBeDefined();
        expect(doc.documentWrapper.document).toBeDefined();
    });

    it("builds professional template C word children with a centered name and sections", () => {
        const children = buildWordTemplateCChildren({
            name: "Long Hang Chung",
            email: "long@example.com",
            phone: "123",
            linkedin: "linkedin.com/in/long",
            summary: "Full-stack developer.",
            skills: ["Frontend: React, Vite", "Node.js", "Express", "PostgreSQL"],
            projects: ["<p><strong>Shelf Nudge</strong></p><ul><li>Built analytics dashboard.</li></ul>"],
            education: [
                {
                    degree: "BSc Computer Science",
                    school: "Durham University",
                    startDate: "2021-10-01",
                    endDate: "2024-07-01"
                }
            ],
            sectionLayout: {
                left: ["personal", "skills"],
                right: ["summary", "projects", "education"],
                editorCardOrder: []
            }
        });

        expect(children.length).toBeGreaterThan(5);
        expect(buildWordDocument({ name: "Long", skills: ["React"], education: [{ school: "Durham" }] }, "C")).toBeDefined();
    });

    it("generates template A HTML with personal first and skills below summary", () => {
        const cvData = {
            name: "Jane Doe",
            email: "jane@example.com",
            summary: "Summary block",
            workExperience: ["<p>Work block</p>"],
            skills: ["React"],
            sectionLayout: {
                left: ["personal", "skills", "certifications", "awards"],
                right: ["summary", "work", "volunteer", "education", "projects"],
                editorCardOrder: []
            }
        };

        const html = generateHTML(cvData, "A");
        const personalIndex = html.indexOf("Personal Info");
        const summaryIndex = html.indexOf("Profile Summary");
        const skillsIndex = html.indexOf("Skills");
        const workIndex = html.indexOf("Work Experience");

        expect(personalIndex).toBeGreaterThan(-1);
        expect(summaryIndex).toBeGreaterThan(personalIndex);
        expect(skillsIndex).toBeGreaterThan(summaryIndex);
        expect(workIndex).toBeGreaterThan(skillsIndex);
        expect(summaryIndex).toBeGreaterThan(-1);
        expect(html).not.toContain("<h3>Certifications</h3>");
        expect(html).not.toContain("<h3>Awards</h3>");
    });

    it("normalizes stale sectionLayout and still renders populated missing sections", () => {
        const cvData = {
            name: "Jane Doe",
            certifications: ["<p>AWS SA</p>"],
            sectionLayout: {
                left: ["personal", "skills"],
                right: ["summary", "work"],
                editorCardOrder: ["personal", "summary", "work", "skills"]
            }
        };

        const html = generateHTML(cvData, "B");

        expect(html).toContain("Certifications");
        expect(html).toContain("<p>AWS SA</p>");
    });

    it("omits empty optional sections and N/A placeholders in output", () => {
        const cvData = {
            name: "Jane Doe",
            email: "jane@example.com",
            summary: "",
            workExperience: ["<p>Work block</p>"],
            skills: ["React"],
            education: [{ school: "Durham University", degree: "BSc Computer Science" }],
            certifications: [],
            awards: [],
            volunteerExperience: [],
            projects: []
        };

        const html = generateHTML(cvData, "B");

        expect(html).not.toContain("<h3>Certifications</h3>");
        expect(html).not.toContain("<h3>Awards</h3>");
        expect(html).not.toContain("<h3>Profile Summary</h3>");
        expect(html).not.toContain("N/A");
    });

    it("renders additional info only when populated", () => {
        const populated = generateHTML(
            {
                name: "Jane Doe",
                email: "jane@example.com",
                additionalInfo: "<p>Security clearance eligible.</p>"
            },
            "A"
        );
        const empty = generateHTML(
            {
                name: "Jane Doe",
                email: "jane@example.com",
                additionalInfo: ""
            },
            "A"
        );

        expect(populated).toContain("<h3>Additional Info</h3>");
        expect(populated).toContain("Security clearance eligible.");
        expect(empty).not.toContain("<h3>Additional Info</h3>");
    });
});
