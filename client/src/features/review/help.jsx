/* eslint-disable react-refresh/only-export-components -- a content file: constants of JSX, no components to hot-reload */
// Plain-language help for the officer screens, shown behind "i" buttons. One place, so the wording
// stays consistent and can be reviewed (or translated) without touching the screens.

const Steps = ({ children }) => <ol className="list-decimal space-y-1 pl-5">{children}</ol>;

export const HELP = {
  // Case-level
  progress: (
    <>
      <p>The five steps of reviewing one case, left to right. A full bar means the step is done.</p>
      <Steps>
        <li><strong>Start review</strong>: you take the case. Nothing else can be done until you do this.</li>
        <li><strong>Check documents</strong>: open each file, check the values it shows, and verify it, or flag it if something is wrong. A file is done when it is verified and its values are confirmed.</li>
        <li><strong>Corrections</strong>: ask the applicant to fix something, and resolve their reply.</li>
        <li><strong>Decide</strong>: approve or reject. It opens when everything before it is done.</li>
      </Steps>
    </>
  ),
  eligibility: (
    <>
      <p>The system compares what the applicant <em>declared</em> with the scheme’s rules. “Met” means the rule is satisfied, “Not met” means it is not, and “Cannot tell” means a value is missing.</p>
      <p>This is only a first check on the applicant’s own words. It is checked again, on the values you confirm below, before you can approve.</p>
    </>
  ),
  readiness: (
    <>
      <p>These are the same conditions the system checks when you press Approve. Each step is either done or tells you exactly what is missing.</p>
      <p>“Go there” takes you to the place that fixes it. Approve switches on only when every step is done. You can reject at any time, with a reason.</p>
    </>
  ),
  values: (
    <>
      <p>Merit ranking must not depend on what applicants typed. So ranking uses only values <strong>you</strong> confirmed from a verified document. They are confirmed in the Documents tab, in the same step as verifying the file. There is nowhere else to confirm a value.</p>
      <p>The table shows what the applicant declared, what you confirmed, and the document it came from. “Check again” means the document or the applicant’s answer changed afterwards. Open the document to check it again. If a value is wrong, send the applicant a correction.</p>
    </>
  ),
  documentValues: (
    <>
      <p>Some documents show details that eligibility and ranking depend on (for example, the marksheet shows the percentage). Reading the file is the same act as verifying it, so you confirm those values in the same step.</p>
      <p>Each value starts as the applicant declared it. If the file shows something different, change the value to what the <strong>file</strong> says. Then press <strong>Verify and confirm values</strong>.</p>
    </>
  ),
  // Documents
  documents: <p>Every file the applicant uploaded. The tag shows whether you have checked it. Select a file to see it, what the system read from it, and to verify it. Only the latest version of each document counts.</p>,
  verification: (
    <>
      <p><strong>Verify</strong> means you have looked at this file and it is genuine and readable. If the file shows details used for ranking, you confirm them in the same step. It applies to this version only.</p>
      <p><strong>Flag for correction</strong> marks the file as having a problem. It needs a note saying what is wrong. Flagging does not contact the applicant by itself: use the Corrections tab to ask them to fix it.</p>
    </>
  ),
  verificationNote: <p>Optional when you verify. Required when you flag the file, so the record says what was wrong.</p>,
  ocr: <p>The system reads the text in the file to help you compare it with what was declared. It does not know whether a document is genuine. Always check the file yourself.</p>,
  // Corrections
  corrections: <p>Requests you have made to the applicant, and their answers. When an applicant has replied, check the new document, then use “Resolve after re-review” and add a note of what you checked.</p>,
  correctionProcess: (
    <>
      <p>Use this when something the applicant gave is wrong or unclear.</p>
      <Steps>
        <li>Pick the <strong>detail</strong> and/or the <strong>document</strong> that needs fixing.</li>
        <li>Say <strong>what is wrong</strong>. The applicant reads this.</li>
        <li>Optionally say <strong>what to do</strong> about it.</li>
        <li>Check the preview, then <strong>Send correction</strong>.</li>
      </Steps>
      <p>The case then waits for the applicant. They can change only what you listed.</p>
    </>
  ),
  correctionField: <p>The answer in the application form that is wrong, for example “Postgraduate percentage”. Leave as None if the problem is only a document.</p>,
  correctionDocument: <p>The uploaded file that needs replacing. Leave as None if the problem is only a typed answer. Choose at least one of detail or document.</p>,
  correctionReason: <p>Explain the problem in plain words. The applicant sees this exactly as you write it, so be specific: “The marksheet shows 72%, but you declared 78%.”</p>,
  correctionAction: <p>Optional, but applicants reply faster when they know the next step: “Upload a clear scan of the full marksheet.”</p>,
  resolutionNote: <p>Write what you checked, for example “New marksheet is legible and matches the declared percentage.” It is kept with the correction.</p>,
  // Decision
  decision: (
    <>
      <p><strong>Approve</strong> records that scrutiny is complete. It is not a scholarship award. It is available only when the checklist is complete.</p>
      <p><strong>Reject</strong> records that the application was not approved. It needs a reason, and <strong>the applicant sees that reason</strong> next to the outcome, so write it for them.</p>
      <p>You confirm in a pop-up before anything is saved.</p>
    </>
  ),
  decisionReason: <p>Optional when you approve: the checklist already shows why it was possible. Required when you reject: the applicant is shown this reason, so write it plainly. An approval note is kept in the record only.</p>,
  // Lists
  casesTabs: <p><strong>Needs my action</strong>: you have something to do. <strong>Waiting on applicant</strong>: you asked for a correction and are waiting. <strong>Decided</strong>: approved or rejected. <strong>All</strong>: everything.</p>,
  caseSearch: <p>Type part of a case reference (for example 60804) or the applicant’s name. The list updates as you type.</p>,
  merit: (
    <>
      <p>A ranking of the approved cases in one cycle, using only the values officers confirmed. It is a preview to help planning, <strong>not</strong> an award.</p>
      <p>Cases that are not approved yet are not ranked. Cases listed under “Needs attention” are approved but have a value that is missing or must be confirmed again.</p>
    </>
  )
};
