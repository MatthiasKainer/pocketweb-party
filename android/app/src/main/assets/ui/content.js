/* Content checklists. The same registry powers type selection and guided interviews. */
(function(g){'use strict';
var types=[
  {
    "id": "blog-post",
    "label": "Blog post",
    "collection": "Blog",
    "aliases": [
      "blog post",
      "blog article",
      "post"
    ],
    "summary": "What is this post about?",
    "slots": [
      {
        "title": "Opening",
        "question": "How do we want to start it? Share an experience, observation or question."
      },
      {
        "title": "Main story",
        "question": "What happened, or what ideas should the article explore?"
      },
      {
        "title": "Takeaway",
        "question": "How should it end?"
      }
    ]
  },
  {
    "id": "project",
    "label": "Project",
    "collection": "Projects",
    "aliases": [
      "project page",
      "project"
    ],
    "summary": "What did you build and why?",
    "slots": [
      {
        "title": "Challenge",
        "question": "What problem or goal motivated the project?"
      },
      {
        "title": "Approach",
        "question": "What was your role, approach and technology?"
      },
      {
        "title": "Outcome",
        "question": "What was the result? Include relevant links."
      }
    ]
  },
  {
    "id": "product",
    "label": "Product",
    "collection": "Products",
    "aliases": [
      "product page",
      "product"
    ],
    "summary": "What is the product and who is it for?",
    "slots": [
      {
        "title": "Benefits",
        "question": "What problems does it solve?"
      },
      {
        "title": "Details",
        "question": "Which features or specifications matter?"
      },
      {
        "title": "Availability",
        "question": "What is the confirmed price and how can someone get it?"
      }
    ]
  },
  {
    "id": "service",
    "label": "Service",
    "collection": "Services",
    "aliases": [
      "service page",
      "service"
    ],
    "summary": "What service do you offer?",
    "slots": [
      {
        "title": "What is included",
        "question": "Who benefits and what is included?"
      },
      {
        "title": "Process",
        "question": "How does working with you proceed?"
      },
      {
        "title": "Next steps",
        "question": "How can people contact or book you?"
      }
    ]
  },
  {
    "id": "case-study",
    "label": "Case study",
    "collection": "Case studies",
    "aliases": [
      "case study"
    ],
    "summary": "Who or what is the case study about?",
    "slots": [
      {
        "title": "Challenge",
        "question": "What challenge did you face?"
      },
      {
        "title": "Solution",
        "question": "What did you actually do and why?"
      },
      {
        "title": "Results",
        "question": "What outcomes can you substantiate?"
      }
    ]
  },
  {
    "id": "event",
    "label": "Event",
    "collection": "Events",
    "aliases": [
      "event page",
      "event"
    ],
    "summary": "What is the event and why attend?",
    "slots": [
      {
        "title": "When and where",
        "question": "What are the confirmed date, time and location?"
      },
      {
        "title": "Programme",
        "question": "What will happen and who is it for?"
      },
      {
        "title": "Registration",
        "question": "How can people attend?"
      }
    ]
  },
  {
    "id": "announcement",
    "label": "Announcement",
    "collection": "News",
    "aliases": [
      "announcement"
    ],
    "summary": "What are you announcing?",
    "slots": [
      {
        "title": "What is new",
        "question": "What has changed or launched?"
      },
      {
        "title": "Context",
        "question": "Who is affected and why?"
      },
      {
        "title": "Next steps",
        "question": "What should readers do next?"
      }
    ]
  },
  {
    "id": "news",
    "label": "News article",
    "collection": "News",
    "aliases": [
      "news article",
      "news story"
    ],
    "summary": "What happened? Give the key verified facts.",
    "slots": [
      {
        "title": "Background",
        "question": "What context matters?"
      },
      {
        "title": "Details",
        "question": "What facts, sources or quotes are confirmed?"
      },
      {
        "title": "What next",
        "question": "What remains uncertain or is expected next?"
      }
    ]
  },
  {
    "id": "tutorial",
    "label": "Tutorial",
    "collection": "Guides",
    "aliases": [
      "tutorial"
    ],
    "summary": "What will a reader learn?",
    "slots": [
      {
        "title": "Prerequisites",
        "question": "What tools or skills are needed?"
      },
      {
        "title": "Steps",
        "question": "Walk through the process in order."
      },
      {
        "title": "Verification",
        "question": "How can readers check their result?"
      }
    ]
  },
  {
    "id": "how-to",
    "label": "How-to guide",
    "collection": "Guides",
    "aliases": [
      "how-to guide",
      "how to guide",
      "how-to"
    ],
    "summary": "What task should readers complete?",
    "slots": [
      {
        "title": "Before starting",
        "question": "What should readers prepare?"
      },
      {
        "title": "Instructions",
        "question": "What are the steps?"
      },
      {
        "title": "Troubleshooting",
        "question": "What can go wrong and how can it be corrected?"
      }
    ]
  },
  {
    "id": "faq",
    "label": "FAQ",
    "collection": "FAQs",
    "aliases": [
      "faq",
      "frequently asked questions"
    ],
    "summary": "What subject should the questions cover?",
    "slots": [
      {
        "title": "Questions and answers",
        "question": "List common questions and your answers."
      },
      {
        "title": "More details",
        "question": "What exceptions or additional questions matter?"
      },
      {
        "title": "Further help",
        "question": "Where can someone find more information?"
      }
    ]
  },
  {
    "id": "team-member",
    "label": "Team member",
    "collection": "Team",
    "aliases": [
      "team member",
      "team profile",
      "staff profile"
    ],
    "summary": "Who is this person and what is their role?",
    "slots": [
      {
        "title": "Background",
        "question": "What relevant experience can you share?"
      },
      {
        "title": "Responsibilities",
        "question": "What do they work on?"
      },
      {
        "title": "Contact",
        "question": "Which public contact or profile details may be included?"
      }
    ]
  },
  {
    "id": "testimonial",
    "label": "Testimonial",
    "collection": "Testimonials",
    "aliases": [
      "testimonial",
      "customer story"
    ],
    "summary": "Who is providing the testimonial?",
    "slots": [
      {
        "title": "Experience",
        "question": "What did the person experience?"
      },
      {
        "title": "Quote",
        "question": "Provide the actual approved quotation, if any."
      },
      {
        "title": "Attribution",
        "question": "How may the person or organisation be credited?"
      }
    ]
  },
  {
    "id": "portfolio",
    "label": "Portfolio piece",
    "collection": "Portfolio",
    "aliases": [
      "portfolio piece",
      "portfolio item",
      "work sample"
    ],
    "summary": "What work are you showcasing?",
    "slots": [
      {
        "title": "Brief",
        "question": "What was the creative brief?"
      },
      {
        "title": "Process",
        "question": "What techniques and contributions matter?"
      },
      {
        "title": "Result",
        "question": "What did the final work achieve?"
      }
    ]
  },
  {
    "id": "recipe",
    "label": "Recipe",
    "collection": "Recipes",
    "aliases": [
      "recipe"
    ],
    "summary": "What are we making?",
    "slots": [
      {
        "title": "Ingredients",
        "question": "List quantities, ingredients and servings."
      },
      {
        "title": "Method",
        "question": "Describe the cooking steps, times and temperatures."
      },
      {
        "title": "Serving and tips",
        "question": "How should it be served or adapted?"
      }
    ]
  },
  {
    "id": "travel-guide",
    "label": "Travel guide",
    "collection": "Travel",
    "aliases": [
      "travel guide",
      "destination guide"
    ],
    "summary": "Which destination or itinerary?",
    "slots": [
      {
        "title": "Highlights",
        "question": "What places are worth visiting?"
      },
      {
        "title": "Practical details",
        "question": "What transport and timing information is confirmed?"
      },
      {
        "title": "Tips",
        "question": "What would you advise visitors?"
      }
    ]
  },
  {
    "id": "review",
    "label": "Review",
    "collection": "Reviews",
    "aliases": [
      "review"
    ],
    "summary": "What are you reviewing?",
    "slots": [
      {
        "title": "Experience",
        "question": "How did you use or experience it?"
      },
      {
        "title": "Pros and cons",
        "question": "What worked well and what did not?"
      },
      {
        "title": "Verdict",
        "question": "Who would you recommend it to?"
      }
    ]
  },
  {
    "id": "comparison",
    "label": "Comparison",
    "collection": "Comparisons",
    "aliases": [
      "comparison"
    ],
    "summary": "What are you comparing, and for whom?",
    "slots": [
      {
        "title": "Criteria",
        "question": "Which criteria matter?"
      },
      {
        "title": "Differences",
        "question": "What are the factual differences?"
      },
      {
        "title": "Recommendation",
        "question": "Which option fits which situation?"
      }
    ]
  },
  {
    "id": "resource",
    "label": "Resource",
    "collection": "Resources",
    "aliases": [
      "resource page",
      "resource"
    ],
    "summary": "What is the resource and why is it useful?",
    "slots": [
      {
        "title": "Contents",
        "question": "What does it contain?"
      },
      {
        "title": "How to use it",
        "question": "How should someone access or use it?"
      },
      {
        "title": "Links",
        "question": "What are the verified links or further reading?"
      }
    ]
  },
  {
    "id": "documentation",
    "label": "Documentation",
    "collection": "Documentation",
    "aliases": [
      "documentation page",
      "documentation",
      "reference page"
    ],
    "summary": "What system or feature are we documenting?",
    "slots": [
      {
        "title": "Concepts",
        "question": "What concepts or requirements matter?"
      },
      {
        "title": "Usage",
        "question": "Give working examples or instructions."
      },
      {
        "title": "Limits",
        "question": "What limitations or errors should users know?"
      }
    ]
  },
  {
    "id": "release-notes",
    "label": "Release notes",
    "collection": "Releases",
    "aliases": [
      "release notes",
      "changelog",
      "release note"
    ],
    "summary": "Which version or release?",
    "slots": [
      {
        "title": "Added",
        "question": "What features were introduced?"
      },
      {
        "title": "Fixed",
        "question": "What problems were fixed?"
      },
      {
        "title": "Upgrade",
        "question": "What migration steps or known issues apply?"
      }
    ]
  },
  {
    "id": "job",
    "label": "Job posting",
    "collection": "Careers",
    "aliases": [
      "job posting",
      "job listing",
      "vacancy"
    ],
    "summary": "What role are you hiring for?",
    "slots": [
      {
        "title": "Responsibilities",
        "question": "What will the person do?"
      },
      {
        "title": "Requirements",
        "question": "What skills and working conditions apply?"
      },
      {
        "title": "Application",
        "question": "How can candidates apply?"
      }
    ]
  },
  {
    "id": "real-estate",
    "label": "Property listing",
    "collection": "Properties",
    "aliases": [
      "property listing",
      "real estate listing",
      "property"
    ],
    "summary": "What property and location?",
    "slots": [
      {
        "title": "Features",
        "question": "What are the verified size and amenities?"
      },
      {
        "title": "Location",
        "question": "What can you say about the neighbourhood?"
      },
      {
        "title": "Enquiries",
        "question": "What is the confirmed price and viewing process?"
      }
    ]
  },
  {
    "id": "workshop",
    "label": "Workshop",
    "collection": "Workshops",
    "aliases": [
      "workshop"
    ],
    "summary": "What will participants learn or make?",
    "slots": [
      {
        "title": "Audience",
        "question": "Who is it suitable for?"
      },
      {
        "title": "Schedule",
        "question": "What activities, time and materials are confirmed?"
      },
      {
        "title": "Booking",
        "question": "How do people register?"
      }
    ]
  },
  {
    "id": "course",
    "label": "Course",
    "collection": "Courses",
    "aliases": [
      "course"
    ],
    "summary": "What will learners accomplish?",
    "slots": [
      {
        "title": "Curriculum",
        "question": "What topics or modules does it cover?"
      },
      {
        "title": "Format",
        "question": "How is it taught? What prerequisites apply?"
      },
      {
        "title": "Enrollment",
        "question": "How can someone enroll?"
      }
    ]
  },
  {
    "id": "podcast",
    "label": "Podcast episode",
    "collection": "Podcast",
    "aliases": [
      "podcast episode",
      "podcast"
    ],
    "summary": "What is the episode about?",
    "slots": [
      {
        "title": "Guests and topics",
        "question": "Who appears and what is discussed?"
      },
      {
        "title": "Highlights",
        "question": "Which key moments matter?"
      },
      {
        "title": "Listen",
        "question": "Where can people listen?"
      }
    ]
  },
  {
    "id": "newsletter",
    "label": "Newsletter issue",
    "collection": "Newsletter",
    "aliases": [
      "newsletter issue",
      "newsletter"
    ],
    "summary": "What is this issue about?",
    "slots": [
      {
        "title": "Opening",
        "question": "How should we greet readers?"
      },
      {
        "title": "Updates",
        "question": "What news, links or ideas should we share?"
      },
      {
        "title": "Sign-off",
        "question": "How should the issue end?"
      }
    ]
  },
  {
    "id": "publication",
    "label": "Publication",
    "collection": "Publications",
    "aliases": [
      "publication",
      "research paper"
    ],
    "summary": "What publication are you presenting?",
    "slots": [
      {
        "title": "Summary",
        "question": "What question or topic does it address?"
      },
      {
        "title": "Findings",
        "question": "What are the supported conclusions?"
      },
      {
        "title": "Citation",
        "question": "What are the authors, date and source link?"
      }
    ]
  },
  {
    "id": "story",
    "label": "Story",
    "collection": "Stories",
    "aliases": [
      "short story",
      "story"
    ],
    "summary": "What is the story about?",
    "slots": [
      {
        "title": "Beginning",
        "question": "How does the story start?"
      },
      {
        "title": "Middle",
        "question": "What happens next?"
      },
      {
        "title": "Ending",
        "question": "How does it conclude?"
      }
    ]
  },
  {
    "id": "fundraiser",
    "label": "Fundraiser",
    "collection": "Fundraisers",
    "aliases": [
      "fundraiser",
      "fundraising campaign"
    ],
    "summary": "What cause are you raising funds for?",
    "slots": [
      {
        "title": "Purpose",
        "question": "Who benefits and why?"
      },
      {
        "title": "Goal",
        "question": "What is the confirmed target and use of funds?"
      },
      {
        "title": "Support",
        "question": "How can people contribute?"
      }
    ]
  }
];
// `more` adds words per kind in another language ({'blog-post':['blogbeitrag',…]}); German requests are read whatever the app's language.
function match(request,more){
 var words=String(request||'').trim();
 var prefix=/^(?:(?:please\s+)?(?:add|create|write|draft|publish|start|make)\s+(?:me\s+)?(?:(?:a|an|the|another|one more)\s+)?(?:new\s+)?|(?:a\s+|an\s+)?new\s+|(?:bitte\s+)?(?:füg(?:e)?|leg(?:e)?|erstell(?:e)?|schreib(?:e)?|mach(?:e)?|veröffentlich(?:e)?|start(?:e)?)\s+(?:mir\s+)?(?:(?:eine?[nmrs]?|die|der|das|den|noch\s+eine?[nmrs]?)\s+)?(?:neue[nmrs]?\s+)?|(?:eine?[nmrs]?\s+)?neue[nmrs]?\s+)/i;
 if(!prefix.test(words))return null;
 var rest=words.replace(prefix,'');
 var candidates=[];
 types.forEach(function(t){t.aliases.concat((more&&more[t.id])||[]).forEach(function(a){candidates.push({type:t,alias:a});});});
 candidates.sort(function(a,b){return b.alias.length-a.alias.length;});
 for(var i=0;i<candidates.length;i++){
  var c=candidates[i];var r=rest.toLowerCase();
  if(r===c.alias||r.startsWith(c.alias+' ')||r.startsWith(c.alias+':')||r.startsWith(c.alias+'?')||r.startsWith(c.alias+'.')){
   var tail=rest.slice(c.alias.length).trim();
   // A blog landing page is navigation, not an article interview.
   if(c.type.id==='blog-post'&&/^page\b/i.test(tail))continue;
   if(/^(?:section|button|link|card|list|abschnitt|knopf|liste)\b/i.test(tail))continue;
   if(/\b(?:and then|then|und dann|dann)\b/i.test(tail))continue;
   return {type:c.type,seed:tail.replace(/^(?:about|called|named|titled|on|for|über|namens|mit dem titel|zum thema|für)\s+/i,'').replace(/^(?:hinzu|an)\b\s*/i,'').replace(/^[:\s]+/,'').trim()};
  }
 }
 return null;
}
g.PocketContent={types:types,match:match};
})(typeof globalThis!=='undefined'?globalThis:this);
