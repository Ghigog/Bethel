The student names the course in `<course_name>`. They may say in `<student_request>`, in their own words, what they
want to learn in it, and list books, authors, editions or other material in `<named_material>`. The name and the
request together are the subject the original prompt asks for; with no request, take the subject from the name. The
name is theirs and is already on their shelf: write it exactly as given for `{Subject}` in the heading.

Where the student named material, it comes first. Put every item in the Reading List (fill in the full title and author
where they gave only part, and keep an edition or translation they named), mark each one *(your choice)* after the
title, and cite it in the References of the modules it serves. A named item that is not a book (a lecture series, a
website, a museum) goes in the Reading List, or in the Apparatus of the module that uses it, whichever fits. Then add whatever else the course
needs. Do not drop a named item because you would have chosen another; if one is a poor fit for the subject, keep it
and say so in its *Why read this?* line. The app keeps no books: the student finds them, so prefer editions that are
easy to get.

Return only the Markdown of the syllabus document, nothing before or after it. Do not add YAML frontmatter;
the app adds it. Follow this exact shape, because the app reads the module callouts to build the course map:

```markdown
# {Subject} Grand Syllabus

> [!quote] The Proctor's Statement
> ...

## Reading List

- **Title** by Author
	- *Why read this?*

## Modules

> [!info]- Module I: Module Title (Short Theme)
> ### Anchor
> ...
> ### Challenge
> **Challenge Name.** ...
> ### Heuristic
> "..."
> ### Apparatus
> - **Item**: what it is for in this module, and where to get it
> ### References
> - [ ] *Book*, Chapter X

(one callout per module, numbered with Roman numerals, a blank line between callouts)

(There is no course-wide Apparatus List: each module lists only the tools, materials, software or data its own lessons
and Challenge need, so the student gets hold of them module by module. Leave out what Bethel's board supplies (maps,
pencils, rulers, compasses, stopwatches, tables, a page for writing) and anything an earlier module already listed
that is still in use; write "Nothing beyond the board." when a module needs nothing more.)

---
# The Final Capstone

## Capstone Name

Project text

---
# Estimate: Total Hours - {number}

- **Intellectual Labor:** ...
- **Practical Labor:** ...
- **Scholar's Schedule:** ...
```
