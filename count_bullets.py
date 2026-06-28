import fitz

doc = fitz.open("City-List.pdf")

bullet_count = 0
for page_num in range(1, len(doc)):
    page = doc[page_num]
    blocks = page.get_text("dict")["blocks"]
    
    for b in blocks:
        if "lines" in b:
            for l in b["lines"]:
                for s in l["spans"]:
                    # The bullet points use a specific font, often Webdings
                    if "Webdings" in s["font"]:
                        bullet_count += 1

print(f"Total bullet points (cities) in PDF: {bullet_count}")
