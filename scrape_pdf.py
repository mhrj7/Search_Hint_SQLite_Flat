import fitz
import pandas as pd

doc = fitz.open("City-List.pdf")
all_items = []

current_state = None # Moved outside the page loop!

for page_num in range(1, len(doc)):
    page = doc[page_num]
    blocks = page.get_text("dict")["blocks"]
    
    spans = []
    for b in blocks:
        if "lines" in b:
            for l in b["lines"]:
                for s in l["spans"]:
                    text = s["text"].strip()
                    if not text: continue
                    if "Webdings" in s["font"]: continue
                    
                    x0, y0, x1, y1 = s["bbox"]
                    spans.append({
                        "text": text,
                        "color": s["color"],
                        "x0": x0,
                        "y0": y0
                    })
    
    # Sort columns correctly per page
    spans.sort(key=lambda s: (round(s["x0"] / 50), s["y0"]))
    
    i = 0
    while i < len(spans):
        s = spans[i]
        if s["color"] == 16089631: # State heading
            state_parts = [s["text"]]
            j = i + 1
            while j < len(spans) and spans[j]["color"] == 16089631:
                state_parts.append(spans[j]["text"])
                j += 1
            current_state = " ".join(state_parts)
            i = j
        else:
            if current_state:
                all_items.append({"State": current_state, "City": s["text"]})
            i += 1

df = pd.DataFrame(all_items)

# Filter out non-state sections
df = df[~df['State'].isin(['Travel Destinations', 'Cities with House Addresses*'])]

# Drop duplicates
df = df.drop_duplicates(subset=['City', 'State'], keep='first')

df['L_id'] = range(1, len(df) + 1)
df = df[['L_id', 'City', 'State']]

df.to_csv("manager_cities.csv", index=False)
print(f"Successfully generated manager_cities.csv with {len(df)} rows.")
