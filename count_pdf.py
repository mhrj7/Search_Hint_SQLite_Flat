import fitz

doc = fitz.open("City-List.pdf")

total_cities = 0
for page_num in range(1, len(doc)):
    page = doc[page_num]
    blocks = page.get_text("dict")["blocks"]
    
    for b in blocks:
        if "lines" in b:
            for l in b["lines"]:
                for s in l["spans"]:
                    text = s["text"].strip()
                    if not text: continue
                    # Webdings are bullets
                    if "Webdings" in s["font"]: continue
                    if s["color"] != 16089631: # Not a state heading
                        total_cities += 1

print(f"Total city spans found in PDF: {total_cities}")
