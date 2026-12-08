# Lab Results

Keep your blood work and other lab tests in one place, see each marker over time, and check it against its reference range. Lab results are on the web (**Lab results** tab, or the **Add** menu) and in the mobile app (**Library → Lab results**).

Lab results are on by default. To hide them, turn them off in **Settings → Features**: the website and the mobile app each have their own switch, so you can keep them in one and hide them in the other. Turning them off only hides them (the tab, the Add menu entry, the Library row and the Dashboard card); your results are kept and come back when you turn them on again. With a server that does not have **Settings → Features** yet, lab results stay on and the switch asks you to update the server.

## Markers

A marker is one thing a lab measures, such as HbA1c, LDL or vitamin D. SparkyFitness has built-in markers with a default unit and an adult reference range, and you can add your own. A built-in marker appears in the list once it has a result; your own markers always appear.

## Adding a result

Choose **Add lab result**, pick a marker (or type a new name to create your own), then enter the date, the result, the unit and, if your report prints one, the reference range. The unit and range start from your latest result for that marker, or from the built-in default (the default range uses the sex on your profile when it differs by sex). Labs differ, so use the range printed on your report: it is saved with that result.

Each result keeps its own unit and range, so a result is judged against the range it was saved with. Units are never converted: results in a different unit from the marker's are listed but not drawn on its chart.

### Fasting

Each result can be marked **Fasting**, **Not fasting**, or left as **Not recorded** (the default). Fasting matters for markers such as glucose and triglycerides. On a marker's page you can show only fasting or only non-fasting results, and the chart draws fasting results as filled dots and non-fasting ones as hollow dots.

When importing a report, the AI reads "Fasting: Yes/No" from the report and fills in the choice for the whole report; you can change it. A choice there applies to every result. Left as **Not recorded**, results the report marks on their own (such as "Glucose, Fasting", a leading "F" as in "F CHOLESTEROL, TOTAL", or the Fasting Glucose and Fasting Insulin markers) are saved as fasting.

**Glucose** is a marker of its own, separate from **Fasting Glucose**: a report printing just "Glucose" goes to Glucose, and its fasting flag says whether it was taken fasting. Results imported as Fasting Glucose before this change stay there; to keep all your glucose results together, merge Fasting Glucose into Glucose (see below).

## Viewing by date

The Lab results page has two views: **By marker** (one row per marker, with its latest result) and **By date** (one group per day, listing every result taken that day). Use **By date** to see a whole panel from one blood draw together.

## Cleaning up markers

- **Rename** a marker from its page. Renaming a built-in marker gives it your own name, which only you see; a report that prints that name is matched to it. **Use "…"** in the rename box goes back to the built-in name.
- **Move** one result to another marker (the arrows button beside it) when a single result was filed under the wrong marker. The result keeps its value, unit and range.
- **Merge** markers that are really the same test (for example "Glucose" and "Glucose, fasting"). Pick the marker to keep and the ones to fold into it, then **Preview**: it shows how many results will move, any results whose unit differs from the kept marker, and days that would end up with two results. **Merge** then moves every result to the kept marker and deletes your own markers that were merged in. A built-in marker can be merged in too; it is not deleted, it simply has no results left.
- After a merge, the merged names are remembered: a later report import or a new result with one of those names goes straight to the kept marker, so the duplicates do not come back. Renaming a marker, or creating one, with a remembered name makes that name stand on its own again.

## Importing a report

Choose **Import from a report** and pick a PDF, or a photo or screenshot, of a lab report (up to 14 MB). Your active AI provider reads it and the results come back for review; **nothing is saved until you confirm**, and the report itself is not stored.

- Each row is matched to a built-in marker, one of your own, or a new marker.
- Check or correct each value, and untick any row you do not want.
- A second result for the same marker in one report is blocked.
- A unit that differs from the marker's earlier results shows a warning.

The whole report is saved in one step: if it fails, nothing is stored. If the connection drops while saving, the review is locked and **Save** again sends exactly the same report, which is stored only once. Choosing or scanning the report again starts a new import, so a report that did save the first time would then be saved twice; check the list before importing it again. You need an AI provider set up under **Settings → AI**.

## Importing from C-CDA clinical health records

You can also import historical lab panels from electronic health records in C-CDA format under **Settings → Data Import → C-CDA Health Records**. You can upload an uncompressed XML file (such as Epic MyChart `DOC*.XML`) or a MyChart Lucy `.zip` archive. Extracted lab results are previewed for review, matched against built-in marker presets (such as Glucose, Hemoglobin A1c, Lipid panels), and imported with their original collection dates and reference ranges.

## Deleting

- Delete one result from the marker's history.
- **Delete marker and all results** removes every result of a built-in marker, or your own marker with its results.
- **Delete imported results** (in the page menu) removes everything that came from imported reports, and any marker of your own left empty. Results you entered yourself are kept.

Lab results are private to your account and follow the same sharing rules as check-in data.
