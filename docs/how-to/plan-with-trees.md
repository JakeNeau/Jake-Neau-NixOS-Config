# Plan with trees in Paseo

Use the Plan panel to work out what you want, and then how to build it. A What
tree holds wants and questions. A How tree holds build steps.

## Open the panel

1. Open a workspace of the project in Paseo.
2. Press `Ctrl+K` (`Cmd+K` on macOS), and choose **Open plan**.

To keep a chat beside the plan, open the Explorer with `Ctrl+E`. Then choose
**Plan** from its **+** menu.

## Work out what you want

1. Choose **New What tree**, and name the feature.
2. Choose **Add item**, and type a want. An item that ends with `?` becomes a
   question.
3. Select an item to add items inside it, change its kind, or move it.
4. Select a question, and choose **Answer** when you know the answer.

**Ask in chat** puts the question in the focused chat's message box. The agent
suggests its findings as a note.

The tree is settled when no question is open.

## Work out how to build it

1. Choose **New How tree**, and add the steps.
2. Select a step, and choose **Link What tree** for each feature that it delivers.
3. Choose **Waits for** when a step needs another step first.

| Marker | State | Meaning |
|---|---|---|
| Circle | Ready | You can start the step. |
| Hourglass | Waiting | Another step is unfinished, or a linked What tree is not settled. Select the step to see the reason. |
| Check | Done | The step is complete. |

Press the marker of an innermost step to mark it done. A step with smaller steps
is done when all of them are.

## Decide on suggestions

Agents suggest changes, which appear in the tree with a dashed border. Accept,
edit, or reject each one. An agent can mark a ready step done without approval.

To skip approval for a while, choose **Let agents edit freely** and a duration.
**Stop** ends the permission early.

This rule guides agents but does not contain them. An agent with file access can
still edit the Markdown files.

## Edit the files

The trees are Markdown files in the project's `plans/` folder. Commit them with the
project. A checkout under `repos/` uses the `plans/` folder of its project root.

Keep each `^id` when you edit a file by hand, because links use it. The panel names
the line when it cannot read a file, and leaves that file unchanged.

To delete a tree, delete its file.
