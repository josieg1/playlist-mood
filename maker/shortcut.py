"""The iPhone shortcut that copies an Apple Music playlist and opens the diary maker: python3 maker/shortcut.py <out.shortcut>
Sign the result on a Mac (shortcuts sign --mode anyone -i in -o out), add it to Shortcuts, and share it as an iCloud link."""
import plistlib, sys
PAGE = "https://josieg1.github.io/playlist-mood/make/#apple"
SONGS, LINE, LINES, TEXT, LOOP, LINK = (f"5D1A0E0{n}-7C44-4B52-9A3E-6F0C2B9D4E1{n}" for n in range(1, 7))
attach = lambda value: {"Value": value, "WFSerializationType": "WFTextTokenAttachment"}
output = lambda uuid, name: attach({"Type": "ActionOutput", "OutputUUID": uuid, "OutputName": name})
action = lambda name, **params: {"WFWorkflowActionIdentifier": f"is.workflow.actions.{name}", "WFWorkflowActionParameters": params}

def detail(name, *more):
    return {"Type": "Variable", "VariableName": "Repeat Item", "Aggrandizements": [{"Type": "WFPropertyVariableAggrandizement", "PropertyName": name}, *more]}
day = {"Type": "WFDateFormatVariableAggrandizement", "WFDateFormatStyle": "Custom", "WFDateFormat": "yyyy-MM-dd HH:mm"}
details = [detail("Title"), detail("Artist"), detail("Album"), detail("Duration"), detail("Genre"), detail("Date Added", day)]
line = {"Value": {"string": "\t".join("\ufffc" * len(details)), "attachmentsByRange": {f"{{{i * 2}, 1}}": d for i, d in enumerate(details)}}, "WFSerializationType": "WFTextTokenString"}

shortcut = {
    "WFWorkflowName": "Music Mood Diary",
    "WFWorkflowActions": [
        action("comment", WFCommentActionText="Copies the songs in a playlist you pick, then opens the Music Mood Diary page to add them. The songs stay on your clipboard until you add them there."),
        action("get.playlist", UUID=SONGS, WFPlaylistName=attach({"Type": "Ask"})),
        action("comment", WFCommentActionText="One line for each song: title, artist, album, length, genre and the day it was added."),
        action("repeat.each", GroupingIdentifier=LOOP, WFControlFlowMode=0, WFInput=output(SONGS, "Playlist")),
        action("gettext", UUID=LINE, WFTextActionText=line),
        action("repeat.each", GroupingIdentifier=LOOP, WFControlFlowMode=2, UUID=LINES),
        action("text.combine", UUID=TEXT, text=output(LINES, "Repeat Results"), WFTextSeparator="New Lines", **{"Show-text": True}),
        action("setclipboard", WFInput=output(TEXT, "Combined Text")),
        action("url", UUID=LINK, WFURLActionURL=PAGE),
        action("openurl", WFInput=output(LINK, "URL")),
    ],
    "WFWorkflowClientVersion": "2700.0.4", "WFWorkflowMinimumClientVersion": 900, "WFWorkflowMinimumClientVersionString": "900",
    "WFWorkflowIcon": {"WFWorkflowIconGlyphNumber": 61440, "WFWorkflowIconStartColor": 431817727},
    "WFWorkflowImportQuestions": [], "WFWorkflowTypes": [], "WFWorkflowInputContentItemClasses": [], "WFWorkflowOutputContentItemClasses": [], "WFWorkflowHasOutputFallback": False,
}
with open(sys.argv[1], "wb") as f:
    plistlib.dump(shortcut, f)
